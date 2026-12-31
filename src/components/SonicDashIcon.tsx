interface SonicDashIconProps {
  size?: number;
  className?: string;
}

export function SonicDashIcon({ size = 30, className = '' }: SonicDashIconProps) {
  return <img src={import.meta.env.BASE_URL + 'sonicdash.svg'} width={size} height={size}
    className={className} alt="" aria-hidden="true" />;
}
