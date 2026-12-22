import { Suspense } from 'react';
import { HardwareHub } from '@/ui/hardware/HardwareHub';
export default function HardwarePage() {
  return <Suspense fallback={<p>Ouverture des ateliers…</p>}><HardwareHub /></Suspense>;
}
