'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Alerta, Spinner } from '../ui';

export function FormLogin() {
  const router = useRouter();
  const params = useSearchParams();
  const [error, setError] = useState('');
  const [entrando, setEntrando] = useState(false);
  const iniciado = useRef(false);

  useEffect(() => {
    const code = params.get('code');
    const state = params.get('state');
    const aviso = params.get('error_description') || params.get('error');
    if (aviso && !code) {
      setError(aviso.replace(/\+/g, ' '));
      return;
    }
    if (!code || !state || iniciado.current) return;
    iniciado.current = true;
    setEntrando(true);
    fetch('/api/admin/microsoft/completar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, state }),
    })
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) throw new Error(data.error || 'No se pudo entrar con Microsoft.');
        router.replace('/admin');
        router.refresh();
      })
      .catch((e: Error) => {
        const mensaje = e.message || 'No se pudo entrar con Microsoft.';
        setEntrando(false);
        router.replace(`/admin/login?error=${encodeURIComponent(mensaje)}`);
      });
  }, [params, router]);

  return (
    <div className="mt-6 space-y-4">
      {error && <Alerta>{error}</Alerta>}
      {entrando ? (
        <p className="flex items-center justify-center gap-2 text-sm text-gris">
          <Spinner /> Entrando con Microsoft…
        </p>
      ) : (
        <a
          href="/api/admin/microsoft"
          className="font-poppins inline-flex w-full items-center justify-center rounded-pill bg-azul px-6 py-3 text-sm font-medium text-white hover:bg-azul-hondo"
        >
          Entrar con Microsoft
        </a>
      )}
      <p className="text-xs text-gris">Usa tu cuenta institucional de Uniempresarial.</p>
    </div>
  );
}
