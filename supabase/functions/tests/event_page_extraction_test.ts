import { strict as assert } from 'node:assert'
import {
  discoverOrganizerEventLinks,
  extractEventDescription,
  extractPrizeFromText,
  isBoilerplateDescription,
  titlesMatch,
  unstopEventIdentityMatches,
  unstopEventPageUrl,
} from '../_shared/eventPageExtraction.ts'

Deno.test('extracts visible event description paragraphs from main content', () => {
  const html = `
    <html><body>
      <header><p>Welcome to our website navigation links.</p></header>
      <main>
        <h1>Build for Climate</h1>
        <p>Build a working prototype that helps communities monitor local environmental change using open data and practical technology.</p>
        <p>Teams will present their solution to a panel of mentors and judges at the final showcase.</p>
      </main>
      <footer><p>Privacy policy and cookie settings.</p></footer>
    </body></html>`
  const description = extractEventDescription(html)
  assert.ok(description?.includes('Build a working prototype'))
  assert.ok(description?.includes('final showcase'))
  assert.ok(!description?.includes('Privacy policy'))
})

Deno.test('rejects generic aggregator listing instructions from event descriptions', () => {
  const template = 'Take the date with you and get a reminder a day before. Save a story, square or wide image for this listing.'
  assert.equal(isBoilerplateDescription(template), true)
  const html = '<main><p>Take the date with you and get a reminder a day before. Save a story, square or wide image for this listing.</p></main>'
  assert.equal(extractEventDescription(html), null)
  assert.equal(extractEventDescription('<main><p>A real event overview that explains what participants will build and why the challenge matters.</p></main>', false), null)
})

Deno.test('does not accept thin aggregator promotion as an event description', () => {
  const html = '<html><head><meta name="description" content="Quad AI via Unstop. Register before the deadline. Free to browse, no account."></head><body><p>Log in to continue.</p></body></html>'
  assert.equal(extractEventDescription(html), null)
  assert.equal(isBoilerplateDescription('Via Unstop. Register before the deadline. Free to browse, no account.'), true)
})

Deno.test('builds a public Unstop event detail candidate without changing registration URLs', () => {
  assert.equal(
    unstopEventPageUrl('https://unstop.com/hackathons/hack-devengers-20-devengers-1749441'),
    'https://api.unstop.com/hackathons/hack-devengers-20-devengers-1749441',
  )
  assert.equal(unstopEventPageUrl('https://devpost.com/hackathons/example'), null)
  assert.equal(unstopEventPageUrl('https://unstop.com/jobs/example'), null)
})

Deno.test('matches event titles with aggregator deadline suffixes', () => {
  assert.equal(titlesMatch('PromptWars x Quad Patna', 'PromptWars x Quad Patna - closes Fri 4 Dec'), true)
  assert.equal(titlesMatch('GENESIS 6', 'Different Hackathon - closes Fri 4 Dec'), false)
})

Deno.test('accepts abbreviated Unstop page titles only when the stable event ID matches', () => {
  const sourceId = 'unstop-1836910'
  const officialUrl = 'https://unstop.com/hackathons/protocol-03-code-variant-1836910'
  const apiUrl = 'https://api.unstop.com/hackathons/protocol-03-code-variant-1836910'
  const registerUrl = 'https://unstop.com/competitions/1836910/register'

  assert.equal(unstopEventIdentityMatches(apiUrl, sourceId, officialUrl, registerUrl), true)
  assert.equal(unstopEventIdentityMatches(registerUrl, sourceId, officialUrl), true)
  assert.equal(unstopEventIdentityMatches('https://unstop.com/hackathons/other-event-1836911', sourceId, officialUrl), false)
  assert.equal(unstopEventIdentityMatches('https://example.com/hackathons/protocol-03-code-variant-1836910', sourceId, officialUrl), false)
  assert.equal(unstopEventIdentityMatches('http://unstop.com/hackathons/protocol-03-code-variant-1836910', sourceId, officialUrl), false)
})

Deno.test('discovers same-host event pages from organiser homepages', () => {
  const html = '<a href="/events/dcc-hackathon-2026-cyberstrike-root-probe">ROOT PROBE</a>' +
    '<a href="/about">About</a>' +
    '<a href="https://unstop.com/hackathons/dcc-hackathon-1840666">External listing</a>' +
    '<a href="/events/another-unrelated-event">Unrelated event</a>' +
    '<a href="http://organizer.example.test/events/dcc-hackathon-2026-cyberstrike-root-probe">HTTP duplicate</a>' +
    '<a href="https://user:secret@organizer.example.test/events/dcc-hackathon-2026-cyberstrike-root-probe">Credential URL</a>' +
    '<a href="/events/dcc-hackathon-2026-cyberstrike-root-probe?access_token=secret">Token URL</a>'
  assert.deepEqual(
    discoverOrganizerEventLinks(
      html,
      'https://organizer.example.test/',
      'DCC Hackathon 2026 – CyberStrike | ROOT PROBE',
    ),
    ['https://organizer.example.test/events/dcc-hackathon-2026-cyberstrike-root-probe'],
  )
  assert.deepEqual(
    discoverOrganizerEventLinks(html, 'http://organizer.example.test/', 'DCC Hackathon 2026'),
    [],
  )
})

Deno.test('parses prize multipliers without dropping K/Lakh/Crore units', () => {
  assert.deepEqual(extractPrizeFromText('Prize pool: ₹20K for winning teams'), {
    description: '₹20K',
    amount: 20_000,
    currency: 'INR',
  })
  assert.equal(extractPrizeFromText('Grand prize: INR 1.5 lakh')?.amount, 150_000)
  assert.equal(extractPrizeFromText('No cash awards are offered'), null)
})
