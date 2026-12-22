import {
  Accessibility, Archive, Bot, Camera, CalendarCheck, FileQuestion, CircleHelp, CodeXml, Database, Eye, GraduationCap, HardDriveDownload,
  KeyRound, Laptop, Lightbulb, Moon, MousePointer2, Palette, PanelsTopLeft, RotateCcw, ShieldCheck,
  Sparkles, Trash2, UserPlus, Users, type LucideIcon,
} from 'lucide-react';

// Dans le sommaire et dans la page, une même forme désigne le même réglage.
const icons: Record<string, LucideIcon> = {
  photo: Camera, essai: Lightbulb, connexion: Bot, exemples: FileQuestion, preparation: Accessibility,
  conserver: Archive, retrouver: Eye, echeances: CalendarCheck, accords: ShieldCheck,
  enfants: Users, profil: GraduationCap, style: Palette, confort: Accessibility,
  pointeur: MousePointer2, code: KeyRound, appareils: Laptop, claude: Bot,
  'atelier-codex': CodeXml, sauvegarde: Archive, installation: HardDriveDownload,
  rencontre: RotateCcw, demo: PanelsTopLeft, effacer: Trash2, donnees: Database, adultes: UserPlus,
  reve: Moon, pourquoi: CircleHelp, versions: Archive, 'garde-fous': ShieldCheck,
  autonomie: Accessibility, outils: Sparkles, expert: Eye,
};

export function SectionIcon({ id }: { id?: string }) {
  const Icon = id && Object.hasOwn(icons, id) ? icons[id] : null;
  return Icon ? <Icon size={18} aria-hidden="true" className="parent-section-icon" /> : null;
}
