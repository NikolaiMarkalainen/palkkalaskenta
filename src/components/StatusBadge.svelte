<script lang="ts">
  import type { Status } from '../lib/types'

  let { status, label }: { status: Status; label?: string } = $props()

  const text: Record<Status, string> = {
    ok: 'Kunnossa',
    warn: 'Tarkista',
    err: 'Poikkeama',
    pending: 'Odottaa laskelmaa',
  }
</script>

<span class="badge {status}">
  <svg viewBox="0 0 16 16" aria-hidden="true">
    {#if status === 'ok'}
      <path d="M3.5 8.5l3 3 6-7" />
    {:else if status === 'warn'}
      <path d="M8 4v5M8 12v.01" />
    {:else if status === 'err'}
      <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />
    {:else}
      <path d="M8 4.5V8l2.5 1.5" />
    {/if}
  </svg>
  {label ?? text[status]}
</span>

<style>
  .badge {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 3px 10px 3px 7px;
    border-radius: 999px;
    font-size: 0.78rem;
    font-weight: 650;
    white-space: nowrap;
  }
  svg {
    width: 14px;
    height: 14px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .ok { background: var(--ok-soft); color: var(--ok); }
  .warn { background: var(--warn-soft); color: var(--warn); }
  .err { background: var(--err-soft); color: var(--err); }
  .pending { background: var(--info-soft); color: var(--info); }
</style>
