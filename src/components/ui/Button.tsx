import type { ButtonHTMLAttributes } from 'react'
import { getButtonClassName, type ButtonVariant } from './buttonStyles'

export type { ButtonVariant } from './buttonStyles'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
}

function Button({
  variant = 'primary',
  type = 'button',
  disabled = false,
  className = '',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled}
      className={getButtonClassName(variant, className)}
      {...props}
    />
  )
}

export default Button
