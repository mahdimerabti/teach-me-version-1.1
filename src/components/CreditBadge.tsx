import { useCreditBalance } from '../lib/credits';

type Props = {
  onClick?: () => void;
  language?: 'en' | 'ar' | 'fr';
};

export default function CreditBadge({ onClick }: Props) {
  const balance = useCreditBalance();

  return (
    <button
      type="button"
      onClick={onClick}
      className="h-9 px-2.5 rounded-full tm-soft-pill inline-flex items-center gap-1.5 select-none cursor-pointer"
      aria-label={`Credits: ${balance}`}
    >
      <img
        src="/images/icons/credits.webp"
        alt=""
        aria-hidden="true"
        width={20}
        height={20}
        loading="eager"
        decoding="async"
        className="w-5 h-5 object-contain shrink-0"
      />
      <span className="tm-ink text-xs font-extrabold tabular-nums leading-none">
        {balance}
      </span>
    </button>
  );
}
