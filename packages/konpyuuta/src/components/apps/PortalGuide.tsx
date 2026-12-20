import { PORTAL_ICONS } from '../../lib/socialIcons'

export function PortalGuide({ guides = false }: { guides?: boolean }) {
  return <article className="lx-reading">
    <img src={PORTAL_ICONS[guides ? 'guides' : 'help']} alt="" />
    <h1>{guides ? 'Club Mutant guides' : 'Getting around'}</h1>
    {guides ? <p>Navigation guides and tutorials are coming soon.</p> : <dl>
      <dt>Open an app</dt><dd>Double-click a desktop icon, or choose it from the Applications menu in the top panel.</dd>
      <dt>Switch windows</dt><dd>Click a window’s button in the top panel to raise it. Click the active one to minimize it.</dd>
      <dt>Move and resize</dt><dd>Drag a titlebar to move a window and drag any edge or corner to resize it. Double-click the titlebar to maximize.</dd>
      <dt>Workspaces</dt><dd>The numbers in the bottom panel switch between four desktops. The speaker button in the top panel mutes interface sounds.</dd>
      <dt>Show desktop</dt><dd>The monitor button in the bottom panel hides every window; press it again to bring them back.</dd>
      <dt>Quick message</dt><dd>Friends in the top panel opens Messenger.</dd>
      <dt>Return to the club</dt><dd>Applications → Log out leaves this screen.</dd>
    </dl>}
  </article>
}
