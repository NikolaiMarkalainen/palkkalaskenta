<script lang="ts">
  import type { Snippet } from 'svelte'

  let { children, tone, pad = true }: { children: Snippet; tone?: 'ok' | 'warn' | 'err' | 'brand'; pad?: boolean } = $props()
</script>

<section class={['card', tone, { pad }]}>
  {@render children()}
</section>

<style>
  .card {
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    box-shadow: var(--shadow);
    overflow: hidden;
  }
  .pad { padding: 16px; }
  .ok { border-left: 4px solid var(--ok); }
  .warn { border-left: 4px solid var(--warn); }
  .err { border-left: 4px solid var(--err); }
  .brand { background: var(--brand); border-color: var(--brand); color: #fff; }
  @media (prefers-color-scheme: dark) {
    .brand { background: var(--brand-soft); border-color: var(--line); color: var(--ink); }
  }
</style>
