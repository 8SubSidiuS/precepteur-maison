'use client';

import { use } from 'react';
import { CartablePdfReader } from '@/ui/moi/CartablePdfReader';

export default function CartablePdfPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <CartablePdfReader id={id} />;
}
