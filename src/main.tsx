import { createRoot } from 'react-dom/client'
import '@fortawesome/fontawesome-free/css/all.min.css'
import 'katex/dist/katex.min.css'
import './styles.css'
import Studio from './slides/Studio'
import { useDeck } from './slides/useDeck'

function Facet() {
  const doc = useDeck()
  return <Studio doc={doc}/>
}
createRoot(document.getElementById('root')!).render(<Facet/>)
