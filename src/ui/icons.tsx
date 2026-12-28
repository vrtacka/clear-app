import {
  Beer, Candy, Cigarette, CircleDot, Cloud, Coffee, Cookie, CupSoda, Droplet, Flame, FlaskConical, GlassWater, Leaf, Martini, Moon, Pill,
  Smartphone, Sparkles, Sprout, Tablets, Wind, Wine, Zap, Package, type LucideIcon,
} from 'lucide-react';

export const SUBSTANCE_ICONS: Record<string, { icon: LucideIcon; label: string }> = {
  dot: { icon: CircleDot, label: 'Bodka' }, wine: { icon: Wine, label: 'Víno' }, beer: { icon: Beer, label: 'Pivo' }, martini: { icon: Martini, label: 'Kokteil' },
  pouch: { icon: Package, label: 'Balíček' }, cigarette: { icon: Cigarette, label: 'Cigareta' }, vape: { icon: Wind, label: 'Para' }, cloud: { icon: Cloud, label: 'Dym' },
  coffee: { icon: Coffee, label: 'Káva' }, soda: { icon: CupSoda, label: 'Nápoj' }, zap: { icon: Zap, label: 'Energia' }, leaf: { icon: Leaf, label: 'List' },
  sprout: { icon: Sprout, label: 'Rastlina' }, pill: { icon: Pill, label: 'Kapsula' }, tablets: { icon: Tablets, label: 'Tablety' }, flask: { icon: FlaskConical, label: 'Banka' },
  drop: { icon: Droplet, label: 'Kvapka' }, water: { icon: GlassWater, label: 'Pohár' }, flame: { icon: Flame, label: 'Plameň' }, candy: { icon: Candy, label: 'Cukor' },
  cookie: { icon: Cookie, label: 'Sladkosť' }, moon: { icon: Moon, label: 'Mesiac' }, phone: { icon: Smartphone, label: 'Telefón' }, sparkles: { icon: Sparkles, label: 'Iskry' },
};

export function SubstanceIcon({ name, size = 22 }: { name: string; size?: number }) {
  const Icon = (Object.hasOwn(SUBSTANCE_ICONS, name) ? SUBSTANCE_ICONS[name]! : SUBSTANCE_ICONS.dot!).icon;
  return <Icon size={size} strokeWidth={1.8} aria-hidden />;
}
export function Wordmark() {
  return <span className="wordmark">CLEAR<i>.</i></span>;
}
