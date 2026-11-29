export type ButtonVariant = 'primary' | 'secondary' | 'outline'

export const buttonBaseStyles =
  'inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold transition duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none'

export const buttonVariantStyles: Record<ButtonVariant, string> = {
  primary:
    'bg-[#4263EB] text-white shadow-sm shadow-[#4263EB]/20 hover:-translate-y-0.5 hover:bg-[#3556d8] hover:shadow-md focus-visible:outline-[#4263EB] motion-reduce:transform-none',
  secondary:
    'bg-white text-[#172033] ring-1 ring-inset ring-[#E5EAF2] hover:-translate-y-0.5 hover:bg-[#F7F9FC] hover:shadow-sm focus-visible:outline-[#4263EB] motion-reduce:transform-none',
  outline:
    'border border-[#D7DEEA] bg-transparent text-[#172033] hover:-translate-y-0.5 hover:border-[#4263EB]/40 hover:bg-white hover:text-[#4263EB] focus-visible:outline-[#4263EB] motion-reduce:transform-none',
}

export function getButtonClassName(variant: ButtonVariant = 'primary', className = ''): string {
  return `${buttonBaseStyles} ${buttonVariantStyles[variant]} ${className}`.trim()
}