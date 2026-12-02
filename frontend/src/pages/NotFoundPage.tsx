import { Link } from 'react-router'
import Page from '../components/Page'

export default function NotFoundPage() {
  return (
    <Page title="Page not found – JobPilot">
      <h1>Page not found</h1>
      <p>
        <Link to="/">Go to the home page</Link>
      </p>
    </Page>
  )
}
