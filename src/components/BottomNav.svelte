<script lang="ts">
  import { router, routes } from '../lib/router.svelte'

  const icons: Record<string, string> = {
    yhteenveto: 'M3 11l9-7 9 7v9a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z',
    vuorot: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5',
    laskelmat: 'M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h5',
    tarkistus: 'M4 12l5 5L20 6',
    asetukset: 'M12 9a3 3 0 100 6 3 3 0 000-6zM19 12l2-1-1-3-2 .2-1.3-1.3L17 5l-3-1-1 2h-2L10 4 7 5l.3 2L6 8.2 4 8 3 11l2 1v0l-2 1 1 3 2-.2 1.3 1.3L7 19l3 1 1-2h2l1 2 3-1-.3-2 1.3-1.3 2 .3 1-3z',
  }
</script>

<nav aria-label="Päävalikko">
  {#each routes as r (r.id)}
    <a href="#/{r.id}" class={{ active: router.route === r.id }} aria-current={router.route === r.id ? 'page' : undefined}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d={icons[r.id]} /></svg>
      <span>{r.label}</span>
    </a>
  {/each}
</nav>

<style>
  nav {
    position: fixed;
    inset: auto 0 0 0;
    z-index: 10;
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    height: calc(var(--nav-h) + env(safe-area-inset-bottom));
    padding-bottom: env(safe-area-inset-bottom);
    background: color-mix(in srgb, var(--surface) 92%, transparent);
    backdrop-filter: blur(12px);
    border-top: 1px solid var(--line);
  }
  a {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 3px;
    color: var(--ink-3);
    text-decoration: none;
    font-size: 0.7rem;
    font-weight: 600;
  }
  svg {
    width: 24px;
    height: 24px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .active { color: var(--brand); }
  .active svg { stroke-width: 2.3; }

  @media (min-width: 900px) {
    nav {
      inset: 0 auto 0 0;
      width: 96px;
      height: auto;
      grid-template-columns: 1fr;
      grid-auto-rows: 76px;
      align-content: start;
      padding-top: 84px;
      border-top: 0;
      border-right: 1px solid var(--line);
    }
  }
</style>
