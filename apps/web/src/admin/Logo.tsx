export default function Logo({ size = 36 }: { size?: number }) {
  return (
    <span style={{ width: size, height: size, borderRadius: size / 3, background: "var(--violet)", display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}>
      <svg width={size * 0.55} height={size * 0.55} viewBox="0 0 24 24" fill="none" stroke="#C6F432" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 8l8-4 8 4-8 4-8-4z" />
        <path d="M4 12l8 4 8-4" />
        <path d="M4 16l8 4 8-4" />
      </svg>
    </span>
  );
}
