import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'

const VIRTUAL_USERS = 25
const PASSWORD = 'CodeNexus-CI-Only-Password-2026!'
const runId = randomUUID().replaceAll('-', '').slice(0, 12)

function parseEnvOutput(output) {
  const values = {}
  for (const line of output.replace(/\u001b\[[0-9;]*m/g, '').split(/\r?\n/)) {
    const match = line.match(/^([A-Z_]+)=(.*)$/)
    if (!match) continue
    values[match[1]] = match[2].replace(/^"/, '').replace(/"$/, '')
  }
  return values
}

function readLocalSupabaseConfig() {
  const output = execFileSync('npx', ['supabase', 'status', '--env', '--output-format', 'text'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const values = parseEnvOutput(output)
  const apiUrl = values.API_URL ?? values.SUPABASE_URL
  const anonKey = values.ANON_KEY ?? values.SUPABASE_ANON_KEY
  const serviceKey = values.SERVICE_ROLE_KEY ?? values.SUPABASE_SERVICE_ROLE_KEY
  assert.ok(apiUrl, 'Supabase local API_URL is missing')
  assert.ok(anonKey, 'Supabase local ANON_KEY is missing')
  assert.ok(serviceKey, 'Supabase local SERVICE_ROLE_KEY is missing')
  return { apiUrl, anonKey, serviceKey }
}

function parseJson(body) {
  if (!body) return null
  try { return JSON.parse(body) } catch { return body }
}

async function request(url, { headers = {}, body, method = 'GET' } = {}) {
  const response = await fetch(url, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const payload = parseJson(await response.text())
  if (!response.ok) {
    const message = typeof payload === 'object' && payload
      ? (payload.message ?? payload.msg ?? payload.error_description ?? payload.error ?? JSON.stringify(payload))
      : String(payload ?? response.statusText)
    throw new Error(`${method} ${new URL(url).pathname} returned ${response.status}: ${String(message).slice(0, 500)}`)
  }
  return payload
}

function userHeaders(config, user) {
  return {
    apikey: config.anonKey,
    Authorization: `Bearer ${user.accessToken}`,
    Prefer: 'return=representation',
  }
}

async function rest(config, user, path, options = {}) {
  return request(`${config.apiUrl}/rest/v1/${path}`, {
    ...options,
    headers: { ...userHeaders(config, user), ...(options.headers ?? {}) },
  })
}

async function rpc(config, user, name, args) {
  return rest(config, user, `rpc/${name}`, { method: 'POST', body: args })
}

async function admin(config, path, options = {}) {
  return request(`${config.apiUrl}/auth/v1/admin/${path}`, {
    ...options,
    headers: {
      apikey: config.serviceKey,
      Authorization: `Bearer ${config.serviceKey}`,
      ...(options.headers ?? {}),
    },
  })
}

const config = readLocalSupabaseConfig()
const users = []
const teams = []
const tasks = []
let failure

try {
  // Admin-created identities are confirmed immediately only in this throwaway
  // local project. They are never written to the hosted staging project.
  for (let index = 0; index < VIRTUAL_USERS; index += 1) {
    const email = `cnx-ci-${runId}-${String(index + 1).padStart(2, '0')}@example.invalid`
    const created = await admin(config, 'users', {
      method: 'POST',
      body: {
        email,
        password: PASSWORD,
        email_confirm: true,
        user_metadata: {
          full_name: `Code Nexus CI Student ${index + 1}`,
          college: 'Code Nexus CI',
          branch: 'CSE',
        },
      },
    })
    const identity = created.user ?? created
    assert.ok(identity.id, 'Auth admin did not return the new user id')
    const session = await request(`${config.apiUrl}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: config.anonKey },
      body: { email, password: PASSWORD },
    })
    assert.ok(session.access_token, 'Password login did not return an access token')
    users.push({ id: identity.id, email, accessToken: session.access_token })
  }

  // 25 owners concurrently create real team records through the same RPC used
  // by the app. Every team requires a skill so the requirement write is covered.
  const createdTeams = await Promise.all(users.map(async (owner, index) => {
    const result = await rpc(config, owner, 'create_team_with_requirements', {
      p_name: `CI ${runId} Team ${index + 1}`,
      p_description: 'Temporary concurrent workflow test; removed after CI.',
      p_goal: 'Exercise team collaboration end to end.',
      p_hackathon_id: null,
      p_max_members: 5,
      p_required_skills: [{
        skill_name: 'Python',
        min_proficiency: 3,
        importance: 'required',
        role_name: 'Backend',
      }],
    })
    const id = typeof result === 'string' ? result : result?.id
    assert.ok(id, 'Team creation RPC did not return an id')
    teams[index] = id
    return id
  }))

  // Each owner invites the next account in the ring. The next student accepts
  // their invitation, exercising both the write guard and notification trigger.
  await Promise.all(users.map((owner, index) => {
    const invitee = users[(index + 1) % VIRTUAL_USERS]
    return rest(config, owner, 'team_members', {
      method: 'POST',
      body: {
        team_id: createdTeams[index],
        user_id: invitee.id,
        member_role: 'member',
        status: 'invited',
      },
    })
  }))

  await Promise.all(users.map((invitee, index) => rpc(
    config,
    invitee,
    'respond_to_team_invite',
    { p_team_id: createdTeams[(index + VIRTUAL_USERS - 1) % VIRTUAL_USERS], p_accept: true },
  )))

  // A third student applies to each team and its leader approves the request.
  const joinRequests = await Promise.all(users.map(async (owner, index) => {
    const applicant = users[(index + 2) % VIRTUAL_USERS]
    const rows = await rest(config, applicant, 'team_join_requests?select=id', {
      method: 'POST',
      body: {
        team_id: createdTeams[index],
        applicant_id: applicant.id,
        message: 'Temporary CI join request.',
      },
    })
    const requestId = Array.isArray(rows) ? rows[0]?.id : null
    assert.ok(requestId, 'Join request did not return an id')
    return requestId
  }))

  await Promise.all(users.map((owner, index) => rpc(config, owner, 'respond_to_team_join_request', {
    p_request_id: joinRequests[index],
    p_accept: true,
  })))

  // Every owner creates a task assigned to the accepted invitee. The assignee
  // changes status and comments. Both actions execute as a different account.
  const createdTasks = await Promise.all(users.map(async (owner, index) => {
    const assignee = users[(index + 1) % VIRTUAL_USERS]
    const rows = await rest(config, owner, 'project_tasks?select=id', {
      method: 'POST',
      body: {
        team_id: createdTeams[index],
        title: `CI ${runId} task ${index + 1}`,
        description: 'Temporary task for concurrent workflow verification.',
        owner_user_id: assignee.id,
        created_by: owner.id,
        priority: 'high',
        status: 'todo',
      },
    })
    const taskId = Array.isArray(rows) ? rows[0]?.id : null
    assert.ok(taskId, 'Task insert did not return an id')
    tasks[index] = taskId
    return taskId
  }))

  await Promise.all(users.map(async (assignee, index) => {
    const taskId = createdTasks[(index + VIRTUAL_USERS - 1) % VIRTUAL_USERS]
    await rest(config, assignee, `project_tasks?id=eq.${taskId}`, {
      method: 'PATCH',
      body: { status: 'in_progress' },
    })
    await rest(config, assignee, 'task_comments', {
      method: 'POST',
      body: {
        task_id: taskId,
        author_id: assignee.id,
        body: 'Temporary CI comment; author is the assigned teammate.',
      },
    })
  }))

  // Verify every user can see the correct notifications for their own role:
  // incoming invitation + task assignment, join acceptance, task update/comment.
  const notificationRows = await Promise.all(users.map(async (user, index) => {
    const rows = await rest(config, user, 'user_notifications?select=notification_type,payload&limit=100')
    assert.ok(Array.isArray(rows), 'Notification API did not return an array')
    return { user, index, rows }
  }))

  for (const { user, index, rows } of notificationRows) {
    const ownTeam = createdTeams[index]
    const invitedTeam = createdTeams[(index + VIRTUAL_USERS - 1) % VIRTUAL_USERS]
    const appliedTeam = createdTeams[(index + VIRTUAL_USERS - 2) % VIRTUAL_USERS]
    const typesFor = (teamId) => rows
      .filter(row => row.payload?.team_id === teamId)
      .map(row => row.notification_type)

    assert.ok(typesFor(invitedTeam).includes('team_invite'), `User ${index + 1} is missing invite notification`)
    assert.ok(typesFor(invitedTeam).includes('task_assigned'), `User ${index + 1} is missing task assignment notification`)
    assert.ok(typesFor(appliedTeam).includes('join_accepted'), `User ${index + 1} is missing join acceptance notification`)
    assert.ok(typesFor(ownTeam).includes('task_updated'), `User ${index + 1} is missing task status notification`)
    assert.ok(typesFor(ownTeam).includes('task_comment'), `User ${index + 1} is missing task comment notification`)
  }

  const outboxRows = await request(
    `${config.apiUrl}/rest/v1/whatsapp_notification_outbox?select=id&user_id=in.(${users.map(user => user.id).join(',')})`,
    {
      headers: {
        apikey: config.serviceKey,
        Authorization: `Bearer ${config.serviceKey}`,
      },
    },
  )
  assert.equal(outboxRows.length, 0, 'WhatsApp outbox received messages without a verified opt-in')

  // Cross-account isolation: user i+3 is not a member of team i and cannot
  // read or mutate its task, comment thread, or notification records.
  await Promise.all(users.map(async (owner, index) => {
    const outsider = users[(index + 3) % VIRTUAL_USERS]
    const taskId = createdTasks[index]
    const [taskRows, commentRows, notificationRows] = await Promise.all([
      rest(config, outsider, `project_tasks?id=eq.${taskId}&select=id`),
      rest(config, outsider, `task_comments?task_id=eq.${taskId}&select=id`),
      rest(config, outsider, `user_notifications?payload->>team_id=eq.${createdTeams[index]}&select=id`),
    ])
    assert.equal(taskRows.length, 0, 'unrelated user read another team task')
    assert.equal(commentRows.length, 0, 'unrelated user read another team comments')
    assert.equal(notificationRows.length, 0, 'unrelated user read another team notification')
    const updateRows = await rest(config, outsider, `project_tasks?id=eq.${taskId}&select=id`, {
      method: 'PATCH',
      body: { status: 'done' },
    })
    assert.equal(updateRows.length, 0, 'unrelated user changed another team task')
  }))

  console.log(JSON.stringify({
    ok: true,
    virtualUsers: VIRTUAL_USERS,
    teamsCreated: teams.length,
    invitationsAccepted: VIRTUAL_USERS,
    joinRequestsApproved: VIRTUAL_USERS,
    tasksCreated: tasks.length,
    commentsCreated: VIRTUAL_USERS,
    checks: [
      'signup profile bootstrap',
      'team creation and required skill writes',
      'team invitations and acceptance',
      'join requests and approvals',
      'task assignment and status changes',
      'task comments and stakeholder notifications',
      'cross-account read/write isolation',
      'WhatsApp outbox remains consent-gated',
    ],
  }, null, 2))
} catch (error) {
  failure = error
} finally {
  // The service-role cleanup is confined to this ephemeral CI Supabase project.
  // The job also destroys the entire local project after this script exits.
  try {
    if (teams.length) {
      await request(`${config.apiUrl}/rest/v1/team_projects?id=in.(${teams.join(',')})`, {
        method: 'DELETE',
        headers: {
          apikey: config.serviceKey,
          Authorization: `Bearer ${config.serviceKey}`,
          Prefer: 'return=minimal',
        },
      })
    }
  } catch (error) {
    failure ??= new Error(`Team cleanup failed: ${error.message}`)
  }

  for (const user of users) {
    try {
      await admin(config, `users/${user.id}`, { method: 'DELETE' })
    } catch (error) {
      failure ??= new Error(`Auth cleanup failed for disposable user: ${error.message}`)
    }
  }
}

if (failure) {
  console.error('Code Nexus disposable workflow test failed:', failure)
  process.exitCode = 1
}
