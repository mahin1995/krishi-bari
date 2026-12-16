import type { IconName } from '@/components/Icon';

/** Icon and tint per category slug; unknown (admin-created) categories get the default. */
const STYLES: Record<string, { icon: IconName; color: string }> = {
  all: { icon: 'grid', color: '#F0DFD2' },
  mushroom: { icon: 'mushroom', color: '#f1e8d9' },
  oil: { icon: 'drop', color: '#f5edce' },
  spices: { icon: 'leaf', color: '#f5e4d7' },
  honey: { icon: 'jar', color: '#f4ebd4' },
  pantry: { icon: 'grain', color: '#EEE1CE' },
};

export const categoryStyle = (slug: string) => STYLES[slug] ?? { icon: 'box' as IconName, color: '#F0DFD2' };
