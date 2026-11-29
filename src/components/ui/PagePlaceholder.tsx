import type { ReactNode } from 'react'

interface PagePlaceholderProps {
  title: string
  description: string
  children?: ReactNode
}

function PagePlaceholder({ title, description, children }: PagePlaceholderProps) {
  return (
    <section className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
      <div className="rounded-3xl border border-[#E5EAF2] bg-white p-6 shadow-sm shadow-[#172033]/5 sm:p-8 lg:p-10">
        <h1 className="text-2xl font-semibold tracking-tight text-[#172033] sm:text-3xl">
          {title}
        </h1>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-[#65738B] sm:text-base sm:leading-7">
          {description}
        </p>
        {children ? <div className="mt-6">{children}</div> : null}
      </div>
    </section>
  )
}

export default PagePlaceholder
