'use client';
import { useEffect, useState } from 'react';
import { ButtonLink } from '@/ui/kit';
import { Section } from '@/ui/parents/blocks';
import { fetchFamilyMe, type FamilyMe } from './client';

export function FamilySharingSection() {
  const [me, setMe] = useState<FamilyMe | null>(null);
  useEffect(() => { let alive = true; void fetchFamilyMe().then(value => { if (alive) setMe(value); }); return () => { alive = false; }; }, []);
  if (!me?.identity || (!me.adult && !me.canClaim)) return null;
  const invited = me.adult && !me.adult.responsible;
  return <Section id="adultes" title="Adultes de la famille"
    lead="Chaque parent peut accompagner les enfants et gérer Précepteur avec son propre compte.">
    <p className="text-sm text-ink-soft">Tous les parents peuvent faire les mêmes choses, sauf une : seul le responsable invite d’autres personnes. Un parent invité peut retirer l’accès d’un autre parent invité, mais pas celui du responsable.</p>
    <ButtonLink href="/parents/famille" variant="secondary">{invited ? 'Gérer les accès des adultes' : 'Inviter un adulte'}</ButtonLink>
  </Section>;
}
