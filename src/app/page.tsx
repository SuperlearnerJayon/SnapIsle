export default function HomePage() {
  return (
    <main
      style={{
        minHeight: '100dvh',
        display: 'grid',
        placeItems: 'center',
        padding: '24px',
      }}
    >
      <section
        style={{
          maxWidth: '460px',
          width: '100%',
          background: 'var(--bg-card)',
          border: '1px solid var(--border-warm)',
          borderRadius: '24px',
          padding: '28px',
          boxShadow: '0 10px 30px rgba(52, 43, 36, 0.06)',
        }}
      >
        <p style={{ margin: 0, fontSize: '13px', color: 'var(--accent-sage)', fontWeight: 600 }}>
          拍拍岛 · SnapIsle
        </p>
        <h1 style={{ margin: '8px 0 12px', fontSize: '26px', lineHeight: 1.3 }}>
          把你偏爱的现实一角，带回你的小岛
        </h1>
        <p style={{ margin: 0, fontSize: '15px', lineHeight: 1.6, color: 'var(--ink-muted)' }}>
          仓库骨架与共享契约已就绪。前端小岛与后端 API 将从同一份契约并行接入。
        </p>
      </section>
    </main>
  );
}
