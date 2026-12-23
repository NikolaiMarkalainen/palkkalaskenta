<script lang="ts">
  import BottomNav from './components/BottomNav.svelte'
  import { allRoutes, router } from './lib/router.svelte'
  import Yhteenveto from './screens/Yhteenveto.svelte'
  import Vuorot from './screens/Vuorot.svelte'
  import Laskelmat from './screens/Laskelmat.svelte'
  import Tarkistus from './screens/Tarkistus.svelte'
  import Asetukset from './screens/Asetukset.svelte'
  import Tilastot from './screens/Tilastot.svelte'

  const title = $derived(allRoutes.find((r) => r.id === router.route)?.label ?? '')
</script>

<header>
  <a class="brand" href="#/yhteenveto" aria-label="Palkkatarkistin, etusivulle">
    <img src="./icon.svg" alt="" width="28" height="28" />
    <span>Palkkatarkistin</span>
  </a>
  <span class="tes">Vartiointialan TES 2025–2028</span>
</header>

<main>
  <h1 class="page-title">{title}</h1>
  {#if router.route === 'yhteenveto'}
    <Yhteenveto />
  {:else if router.route === 'vuorot'}
    <Vuorot />
  {:else if router.route === 'laskelmat'}
    <Laskelmat />
  {:else if router.route === 'tarkistus'}
    <Tarkistus />
  {:else if router.route === 'tilastot'}
    <Tilastot />
  {:else}
    <Asetukset />
  {/if}
</main>

<BottomNav />

<style>
  header {
    position: sticky;
    top: 0;
    z-index: 5;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: calc(10px + env(safe-area-inset-top)) 16px 10px;
    background: var(--brand);
    color: #fff;
  }
  :global(:root[data-theme='dark']) header { background: var(--surface); color: var(--ink); border-bottom: 1px solid var(--line); }
  .brand { display: flex; align-items: center; gap: 10px; font-weight: 750; letter-spacing: 0.01em; color: inherit; text-decoration: none; border-radius: 8px; }
  .brand:hover span { text-decoration: underline; text-underline-offset: 3px; }
  .brand img { border-radius: 7px; }
  .tes { font-size: 0.75rem; opacity: 0.75; text-align: right; }

  main {
    max-width: 720px;
    margin: 0 auto;
    padding: 16px 16px calc(var(--nav-h) + 28px + env(safe-area-inset-bottom));
  }
  .page-title { margin: 4px 0 14px; }

  @media (min-width: 900px) {
    header { padding-left: 112px; }
    main { padding-left: 112px; padding-bottom: 40px; max-width: 840px; }
  }
</style>
