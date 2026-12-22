'use client';

import { forwardRef } from 'react';
import { cn } from '@/ui/cn';
import { Button, type ButtonProps } from '@/ui/kit/Button';

/**
 * Un bouton dont l'action est en cours (un envoi au serveur) : il reste atteignable et GARDE LE FOCUS, mais il ne fait plus rien
 * (`aria-disabled`, grisé). Un bouton `disabled` qui a le focus le perd : le navigateur le rend à la page, le lecteur d'écran se
 * tait, et à la fin de l'envoi le parent n'est plus sur son bouton (pour réessayer, par exemple).
 */
export const BusyButton = forwardRef<HTMLButtonElement, ButtonProps & { busy?: boolean }>(function BusyButton(
  { busy = false, onClick, className, sound, ...rest },
  ref
) {
  return (
    <Button
      ref={ref}
      {...rest}
      aria-disabled={busy ? true : undefined}
      onClick={busy ? undefined : onClick}
      sound={busy ? null : sound}
      className={cn(busy && 'cursor-progress opacity-45', className)}
    />
  );
});
