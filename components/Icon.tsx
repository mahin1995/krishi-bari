export type IconName =
  | 'leaf' | 'bag' | 'search' | 'left' | 'grid' | 'mushroom' | 'drop'
  | 'grain' | 'jar' | 'box' | 'truck' | 'plus' | 'close';

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className="icon" aria-hidden="true">
      <use href={`#${name}`} />
    </svg>
  );
}
