'use client';
import { QRCodeSVG } from 'qrcode.react';
import { useEffect, useState } from 'react';
import { requestCorrection } from '../requestCorrection';
import { cameraLink, openPhoto } from './transport';
import { release, type Association, type HomeworkPhone, type PhotoContext } from './HomeworkPhone';

export interface CameraCode {
  url: string;
  tag: string;
  until: number;
  step?: number;
  paired?: boolean;
}

export function PhoneCode({ code }: { code: CameraCode }) {
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    if (code.paired) return;
    const timer = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [code.paired]);
  if (code.paired)
    return (
      <div className="space-y-2" role="status">
        <strong>Étape {code.step} · Le téléphone est prêt</strong>
        <p>
          Prends la photo avec le téléphone <strong>{code.tag}</strong>. La correction apparaîtra ici.
        </p>
      </div>
    );
  const left = Math.max(0, Math.ceil((code.until - now) / 1000));
  return (
    <div className="paper-comparison grid items-center gap-4">
      <div className="mx-auto w-fit max-w-full rounded-xl bg-white">
        <QRCodeSVG
          value={code.url}
          size={254}
          marginSize={4}
          level="M"
          role="img"
          title="QR code pour envoyer une photo à cet exercice"
          className="block h-auto max-w-full"
        />
      </div>
      <div className="space-y-3">
        <p className="font-semibold">
          Scanne ce code avec l’appareil photo du téléphone, puis ouvre le lien.
        </p>
        <p className="text-sm text-ink-soft">
          Code <strong className="text-lg tracking-widest text-ink">{code.tag}</strong>
          {' · '}
          {Math.floor(left / 60)} min {String(left % 60).padStart(2, '0')} s restantes
        </p>
        <p>
          {code.step
            ? 'Scanne ce code une seule fois : il sert pour tout le devoir. Garde cette page ouverte sur les deux appareils.'
            : 'Garde cette page ouverte. La correction apparaîtra ici après l’envoi depuis le téléphone.'}
        </p>
      </div>
    </div>
  );
}

// Seule la réception est répétable. Une coupure ne doit pas doubler une demande Codex.
export async function receivePhoto(
  context: PhotoContext,
  signal: AbortSignal,
  display: (code: CameraCode) => void,
  phone?: HomeworkPhone,
) {
  const step = 'missionId' in context.paper ? context.paper.step : undefined;
  const previous = phone?.link;
  let link: Association | undefined,
    paired = false;
  const transfer = (action: object) => requestCorrection({ ...context, transfer: action }, signal);
  try {
    let code: CameraCode;
    if (phone && previous) {
      const { ticket } = await transfer({ action: 'next', reader: previous.reader, ticket: previous.ticket });
      if (!ticket) throw Error('Association indisponible');
      link = { ...previous, context, ticket };
      if (signal.aborted || phone.link !== previous) {
        release(context, previous.reader);
        phone.forget(previous);
        throw new Error('Demande annulée');
      }
      paired = true;
      phone.save(link);
      code = { tag: link.tag, step, paired, url: '', until: 0 };
    } else {
      const { writer, reader, ttl, ticket } = await transfer({ action: phone ? 'pair' : 'create' });
      if (!writer || !reader || !Number.isFinite(ttl) || (phone && !ticket)) throw Error('QR indisponible');
      const { url, key } = cameraLink(writer, !!phone);
      const tag = writer.slice(0, 5).toUpperCase();
      link = { context, reader, tag, key, ticket };
      code = { url, tag, until: Date.now() + ttl, step };
    }
    if (signal.aborted) throw signal.reason;
    display(code);
    let failures = 0;
    while (!signal.aborted) {
      let response;
      try {
        response = await transfer({
          action: 'receive',
          reader: link.reader,
          ticket: link.ticket,
          paired: paired || undefined,
        });
        failures = 0;
      } catch (e) {
        if (signal.aborted || typeof e === 'number' || ++failures > 3) throw e;
        await new Promise((resolve) => setTimeout(resolve, 1500));
        continue;
      }
      if (signal.aborted) throw signal.reason;
      if (phone && response.paired && !paired) {
        paired = true;
        phone.save(link);
        display({ ...code, url: '', paired });
      }
      if (response.waiting === true) continue;
      if (typeof response.encrypted !== 'string') throw Error('Transfert interrompu');
      return await openPhoto(response.encrypted, link.key, link.ticket);
    }
    throw signal.reason;
  } catch (e) {
    if (phone && !signal.aborted && (e === 403 || e === 410 || e === 409 || !link)) {
      const lost = link ?? previous;
      if (lost) phone.forget(lost);
    }
    throw e;
  } finally {
    if (link && !paired) release(context, link.reader);
    if (link && paired && phone?.link === link) release(context, link.reader, link.ticket);
  }
}
