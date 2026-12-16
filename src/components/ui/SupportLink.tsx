type SupportLinkProps = {
  className?: string
}

function SupportLink({ className }: SupportLinkProps) {
  return (
    <div className={className}>
      <a
        href="https://github.com/Omkar-Biranje/code-nexus/issues/new/choose"
        target="_blank"
        rel="noreferrer noopener"
        className="font-semibold text-[#4263EB] underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4263EB]"
      >
        Report a public technical issue
      </a>
      <p className="mt-1 text-xs leading-5 text-[#8995A9]">
        This opens a public issue tracker. Do not include passwords, verification links, private email details, or other personal information.
      </p>
    </div>
  )
}

export default SupportLink
