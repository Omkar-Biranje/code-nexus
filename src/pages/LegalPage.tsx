import { Link } from 'react-router'

function LegalPage({ kind }: { kind: 'terms' | 'privacy' }) {
  const privacy = kind === 'privacy'
  return <section className="cnx-page-shell mx-auto w-full max-w-4xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
    <div className="rounded-3xl border border-[#E5EAF2] bg-white p-6 shadow-sm sm:p-10">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#4263EB]">Code Nexus · {privacy ? 'Privacy' : 'Terms'}</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight text-[#172033]">{privacy ? 'Privacy Notice' : 'Terms of Use'}</h1>
      <p className="mt-2 text-sm text-[#8995A9]">Last updated: 15 December 2026</p>
      {privacy ? <PrivacyContent /> : <TermsContent />}
      <div className="mt-10 flex flex-wrap gap-3 border-t border-[#E5EAF2] pt-6">
        <Link to="/signup" className="rounded-xl bg-[#4263EB] px-4 py-2.5 text-sm font-semibold text-white">Create an account</Link>
        <Link to="/" className="rounded-xl border border-[#DCE3EF] px-4 py-2.5 text-sm font-semibold text-[#46556E]">Back to home</Link>
      </div>
    </div>
  </section>
}

function PrivacyContent() {
  return <div className="mt-8 space-y-7 text-sm leading-7 text-[#52627A]">
    <section><h2 className="text-lg font-semibold text-[#172033]">Information you provide</h2><p className="mt-2">This may include your name, email address, college, branch, semester, country, timezone, biography, interests, preferred roles, skills and optional skill evidence. The service also stores teams, membership requests, invitations, tasks, assignments, comments, saved hackathons, event registrations and notification preferences that you submit.</p></section>
    <section><h2 className="text-lg font-semibold text-[#172033]">How information is used</h2><p className="mt-2">Information is used to operate your account, show relevant hackathons, calculate explainable teammate matches, manage team workspaces, deliver in-app notifications, support event registration and maintain the service.</p></section>
    <section><h2 className="text-lg font-semibold text-[#172033]">Visibility and sharing</h2><p className="mt-2">Your profile discoverability setting controls whether your student profile can appear in teammate discovery. Team details, tasks and comments are visible to members who have access to that workspace. Registration information may be shared with an organiser when you choose to register. External organiser websites have their own privacy practices.</p></section>
    <section><h2 className="text-lg font-semibold text-[#172033]">Providers and your choices</h2><p className="mt-2">Code Nexus uses third-party services for account authentication, application data storage and website hosting. Optional messaging services may be used when enabled. The operator must publish a current provider list before public beta. You can update profile information, control discoverability and change notification preferences. Account deletion is not currently available as a self-service control.</p></section>
    <section><h2 className="text-lg font-semibold text-[#172033]">Retention and security</h2><p className="mt-2">Information is retained while needed to operate accounts, collaboration features and service records, subject to applicable requirements. Access controls and database policies are used to protect private records. No online service can guarantee absolute security.</p></section>
    <p className="rounded-2xl bg-[#F7F9FC] p-4 text-xs leading-6 text-[#65738B]">Before broad public launch, the service operator must publish a monitored privacy contact and confirm the legal identity, jurisdiction, access/correction/deletion process and data-retention schedule.</p>
  </div>
}

function TermsContent() {
  return <div className="mt-8 space-y-7 text-sm leading-7 text-[#52627A]">
    <section><h2 className="text-lg font-semibold text-[#172033]">Using Code Nexus</h2><p className="mt-2">Use Code Nexus for lawful learning, hackathon discovery and collaboration. Keep your account details secure and provide accurate information when creating a profile, team or event submission.</p></section>
    <section><h2 className="text-lg font-semibold text-[#172033]">Profiles and teamwork</h2><p className="mt-2">You are responsible for the profile details, skills, comments, tasks and other content you submit. Do not impersonate another person, misuse private information, harass users or attempt to access an account or team without permission.</p></section>
    <section><h2 className="text-lg font-semibold text-[#172033]">Hackathon information</h2><p className="mt-2">Event details and registration links may be supplied by organisers or external sources and can change. Check the official organiser page for current dates, eligibility, fees, rules and deadlines. A listing or match score is informational and does not guarantee eligibility, selection, prizes or event availability.</p></section>
    <section><h2 className="text-lg font-semibold text-[#172033]">Third-party services and availability</h2><p className="mt-2">External event websites and communication providers operate under their own terms and privacy practices. Code Nexus does not control their content or availability. Features may change, be suspended or be removed as the service develops.</p></section>
    <section><h2 className="text-lg font-semibold text-[#172033]">Questions</h2><p className="mt-2">For questions about these terms, contact the Code Nexus operator or the institution/team that provided access to this service.</p></section>
    <p className="rounded-2xl bg-[#F7F9FC] p-4 text-xs leading-6 text-[#65738B]">These are plain-language product terms, not a legal opinion. The service operator should review them for the correct legal entity, jurisdiction, contact details and launch arrangements before broad public release.</p>
  </div>
}

export default LegalPage