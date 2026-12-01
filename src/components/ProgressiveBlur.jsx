/** Two masked blur radii plus the sharp scene approximate a continuous radius field. No opaque
 * toolbar plate, scene duplication, event interception, or animated filter. */
export function ProgressiveBlur({ edge = 'top' }) {
  return (
    <div className={`progressive-blur progressive-blur-${edge}`} aria-hidden="true">
      {[6, 22].map(radius => <i key={radius} />)}
    </div>
  );
}
