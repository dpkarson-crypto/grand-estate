import { Smartphone } from 'lucide-react'
import { Dialog } from './Dialog'

/** How to get full screen on an iPhone, where a page cannot ask for it. */
export function HomeScreenDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="Play full screen" icon={<Smartphone size={20} />} onClose={onClose}>
      <div className="min-h-0 overflow-y-auto">
        <p>This browser only allows full screen for games opened from the Home Screen.</p>
        <ol className="my-3 list-decimal space-y-1.5 pl-6 font-medium">
          <li>Tap the browser's Share button. It may be inside the ... menu</li>
          <li>Tap Add to Home Screen, then Add</li>
          <li>Open Grand Estate from its new icon</li>
        </ol>
        <p className="rounded-lg bg-parchment p-3 text-sm">The Home Screen game keeps its own list of resorts. To bring one along, export it here in My Resorts, then import the file there.</p>
      </div>
    </Dialog>
  )
}
