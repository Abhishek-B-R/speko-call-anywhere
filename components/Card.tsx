/** The white rounded panel every screen sits in. */
export default function Card({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`rounded-[28px] bg-white shadow-[0_1px_2px_rgba(20,22,26,0.06),0_12px_40px_rgba(20,22,26,0.08)] ${className}`}>
      {children}
    </div>
  );
}
