'use client';
import { useRouter } from 'next/navigation';

export function BotonSalir() {
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={async () => {
        await fetch('/api/admin/logout', { method: 'POST' });
        router.replace('/admin/login');
        router.refresh();
      }}
      className="font-poppins rounded-pill border border-linea-media px-4 py-1.5 text-xs font-medium text-tinta hover:border-azul hover:text-azul"
    >
      Cerrar sesión
    </button>
  );
}
