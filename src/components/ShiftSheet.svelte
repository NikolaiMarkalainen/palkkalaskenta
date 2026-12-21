<script lang="ts">
  import { splitShift, shiftMinutes } from '../core/shiftHours'
  import { dayInfo } from '../core/holidays'
  import { day, hm } from '../lib/format'
  import type { ShiftInput, StoredShift } from '../storage'

  let {
    shift,
    defaults,
    onsave,
    ondelete,
    onclose,
  }: {
    /** Muokattava vuoro; puuttuu, kun lisätään uutta */
    shift?: StoredShift
    defaults: ShiftInput
    onsave: (input: ShiftInput) => Promise<void>
    ondelete?: () => Promise<void>
    onclose: () => void
  } = $props()

  // Lomakkeen alkuarvot otetaan kerran avaushetkellä.
  const initial = (() => shift ?? defaults)()
  let form = $state<ShiftInput>({ date: initial.date, start: initial.start, end: initial.end, note: initial.note ?? '' })
  let saving = $state(false)
  let dialog: HTMLDialogElement

  const valid = $derived(/^\d{4}-\d{2}-\d{2}$/.test(form.date) && /^\d{2}:\d{2}$/.test(form.start) && /^\d{2}:\d{2}$/.test(form.end))
  const minutes = $derived(valid ? shiftMinutes(form.start, form.end) : 0)
  const split = $derived(valid ? splitShift(form) : undefined)
  const error = $derived(
    !valid ? 'Täytä päivä ja kellonajat.' : form.start === form.end ? 'Alku ja loppu eivät voi olla samat.' : '',
  )
  const warning = $derived(minutes > 16 * 60 ? 'Yli 16 tunnin vuoro: tarkista ajat (TES § 10).' : minutes > 12 * 60 ? 'Yli 12 tunnin vuoro (TES § 10, § 31).' : '')

  $effect(() => {
    dialog.showModal()
    return () => dialog.close()
  })

  async function submit(e: SubmitEvent) {
    e.preventDefault()
    if (error || saving) return
    saving = true
    try {
      await onsave({ ...form })
    } finally {
      saving = false
    }
  }

  async function remove() {
    if (!ondelete || !confirm('Poistetaanko vuoro?')) return
    await ondelete()
  }

  const tags: { key: 'la' | 'su' | 'erla'; label: string }[] = [
    { key: 'la', label: 'La' },
    { key: 'su', label: 'Su/pyhä' },
    { key: 'erla', label: 'ErLa' },
  ]
</script>

<dialog bind:this={dialog} onclose={onclose} aria-labelledby="shift-title">
  <form onsubmit={submit}>
    <header class="spread">
      <h2 id="shift-title">{shift ? 'Muokkaa vuoroa' : 'Uusi vuoro'}</h2>
      <button type="button" class="x" aria-label="Sulje" onclick={() => dialog.close()}>✕</button>
    </header>

    <label class="field">
      <span>Päivä (vuoron alku)</span>
      <input type="date" required bind:value={form.date} />
    </label>
    <div class="two">
      <label class="field">
        <span>Alkaa</span>
        <input type="time" required bind:value={form.start} />
      </label>
      <label class="field">
        <span>Päättyy</span>
        <input type="time" required bind:value={form.end} />
      </label>
    </div>
    <label class="field">
      <span>Lisätieto (valinnainen)</span>
      <input type="text" maxlength="120" placeholder="esim. kohde, pidennys, hälytys" bind:value={form.note} />
    </label>

    {#if split && !error}
      <div class="preview">
        <div class="spread">
          <strong class="num">{hm(split.total)} h</strong>
          <span class="subtle">
            {day(form.date)}{#if split.overnight} → {day(split.days[1].date)} (yön yli){/if}
          </span>
        </div>
        <div class="chips">
          {#if split.hours.normaali}<span class="chip">Päivä {hm(split.hours.normaali)}</span>{/if}
          {#if split.hours.ilta}<span class="chip ilta">Ilta {hm(split.hours.ilta)}</span>{/if}
          {#if split.hours.yo}<span class="chip yo">Yö {hm(split.hours.yo)}</span>{/if}
          {#if split.hours.suIlta}<span class="chip ilta">Su ilta {hm(split.hours.suIlta)}</span>{/if}
          {#if split.hours.suYo}<span class="chip yo">Su yö {hm(split.hours.suYo)}</span>{/if}
          {#if split.hours.erlaIlta}<span class="chip ilta">ErLa ilta {hm(split.hours.erlaIlta)}</span>{/if}
          {#if split.hours.erlaYo}<span class="chip yo">ErLa yö {hm(split.hours.erlaYo)}</span>{/if}
          {#each tags as t (t.key)}
            {#if split.hours[t.key]}<span class="chip {t.key}">{t.label} {hm(split.hours[t.key] ?? 0)}</span>{/if}
          {/each}
        </div>
        {#each split.days.filter((d) => d.name) as d (d.date)}
          <span class="subtle">📅 {day(d.date)} {d.name} ({dayInfo(d.date).type === 'erla' ? 'erityislauantai +50 %' : '+100 %'})</span>
        {/each}
      </div>
    {/if}

    {#if error && form.date}<p class="msg err">{error}</p>{/if}
    {#if warning && !error}<p class="msg warn">{warning}</p>{/if}

    <div class="actions">
      {#if shift && ondelete}
        <button type="button" class="btn danger" onclick={remove}>Poista</button>
      {/if}
      <button type="submit" class="btn primary" disabled={!!error || saving}>{saving ? 'Tallennetaan…' : 'Tallenna'}</button>
    </div>
  </form>
</dialog>

<style>
  dialog {
    width: min(520px, 100vw);
    max-width: 100vw;
    margin: auto auto 0;
    padding: 0;
    border: 0;
    border-radius: 20px 20px 0 0;
    background: var(--surface);
    color: var(--ink);
    box-shadow: 0 -10px 40px rgb(0 0 0 / 20%);
  }
  @media (min-width: 600px) {
    dialog { margin: auto; border-radius: 20px; }
  }
  dialog::backdrop { background: rgb(15 20 28 / 45%); }
  form {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 18px 18px calc(18px + env(safe-area-inset-bottom));
  }
  .x { border: 0; background: none; font-size: 1.1rem; width: 40px; height: 40px; cursor: pointer; color: var(--ink-2); }
  .field { display: flex; flex-direction: column; gap: 6px; }
  .field > span { font-size: 0.85rem; font-weight: 650; color: var(--ink-2); }
  input {
    min-height: 46px;
    padding: 0 12px;
    border-radius: 10px;
    border: 1px solid var(--line);
    background: var(--surface-2);
    font-size: 1rem;
  }
  .two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .preview {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px;
    border-radius: var(--radius-sm);
    background: var(--surface-2);
  }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .chip { font-size: 0.78rem; font-weight: 650; padding: 3px 8px; border-radius: 7px; background: var(--c-normal); color: #fff; }
  .chip.ilta { background: var(--c-ilta); }
  .chip.yo { background: var(--c-yo); }
  .chip.la { background: var(--c-la); }
  .chip.su { background: var(--c-su); }
  .chip.erla { background: var(--c-erla); }
  .msg { font-size: 0.88rem; padding: 8px 12px; border-radius: 8px; }
  .msg.err { background: var(--err-soft); color: var(--err); }
  .msg.warn { background: var(--warn-soft); color: var(--warn); }
  .actions { display: flex; gap: 8px; justify-content: flex-end; }
  .actions .primary { flex: 1; }
  .btn:disabled { opacity: 0.5; cursor: not-allowed; }
  .danger { color: var(--err); }
</style>
