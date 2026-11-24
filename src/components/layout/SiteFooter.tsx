function SiteFooter() {
  const currentYear = new Date().getFullYear()

  return (
    <footer className="border-t border-slate-800/80 bg-slate-950">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-2 px-4 py-6 text-sm text-slate-400 sm:px-6 lg:px-8">
        <p className="font-medium text-slate-300">CODE NEXUS</p>
        <p>Discover hackathons, connect with collaborators, and build meaningful projects.</p>
        <p className="text-slate-500">© {currentYear} Code Nexus. All rights reserved.</p>
      </div>
    </footer>
  )
}

export default SiteFooter
