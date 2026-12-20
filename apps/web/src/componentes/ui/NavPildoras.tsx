import { Enlace } from '../Enlace.js';

/** Navegación entre rutas (no es un `tablist`): el enlace actual lleva `aria-current="page"`. */
export function NavPildoras({
  enlaces,
  actual,
  etiqueta,
}: {
  enlaces: readonly { href: string; texto: string }[];
  actual: string;
  etiqueta: string;
}) {
  return (
    <nav className="nav-pildoras" aria-label={etiqueta}>
      <ul>
        {enlaces.map(({ href, texto }) => (
          <li key={href}>
            <Enlace href={href} actual={href === actual}>
              {texto}
            </Enlace>
          </li>
        ))}
      </ul>
    </nav>
  );
}
