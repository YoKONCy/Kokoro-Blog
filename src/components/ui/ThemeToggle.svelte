<script lang="ts">
  import { onMount } from 'svelte';

  let dark = $state(false);

  function apply(value: boolean) {
    dark = value;
    document.documentElement.classList.toggle('dark', dark);
  }

  onMount(() => {
    dark = document.documentElement.classList.contains('dark');
    const system = matchMedia('(prefers-color-scheme: dark)');
    const sync = () => {
      let saved;
      try { saved = localStorage.getItem('theme'); } catch { return; }
      apply(saved === 'dark' || (saved !== 'light' && system.matches));
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === 'theme' || event.key === null) sync();
    };
    system.addEventListener('change', sync);
    window.addEventListener('storage', onStorage);
    return () => {
      system.removeEventListener('change', sync);
      window.removeEventListener('storage', onStorage);
    };
  });

  function toggle() {
    apply(!dark);
    try {
      localStorage.setItem('theme', dark ? 'dark' : 'light');
    } catch {
      // 禁用存储时仅切换当前页面。
    }
  }
</script>

<button
  onclick={toggle}
  class="theme-switch"
  type="button"
  role="switch"
  aria-checked={dark}
  aria-label="深色模式"
  title={dark ? '切换到浅色模式' : '切换到深色模式'}
>
  <svg class="sun" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" aria-hidden="true">
    <circle cx="12" cy="12" r="4.3" />
    <path d="M12 2v2.5m0 15V22M2 12h2.5m15 0H22M4.9 4.9l1.8 1.8m10.6 10.6 1.8 1.8M19.1 4.9l-1.8 1.8M6.7 17.3l-1.8 1.8" />
  </svg>
  <svg class="moon" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round" aria-hidden="true">
    <path d="M20.7 14.2A9 9 0 1 1 9.8 3.3a8.5 8.5 0 0 0 10.9 10.9Z" />
    <path fill="currentColor" stroke="none" d="M17 2q0 5 5 5-5 0-5 5 0-5-5-5 5 0 5-5Z" />
  </svg>
</button>
