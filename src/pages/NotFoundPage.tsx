import { Link } from 'react-router'
import Button from '../components/ui/Button'
import PagePlaceholder from '../components/ui/PagePlaceholder'

function NotFoundPage() {
  return (
    <PagePlaceholder
      title="Page Not Found"
      description="The requested page could not be found. Use the navigation or return to the home page to continue exploring Code Nexus."
    >
      <Link to="/">
        <Button variant="secondary">Return to Home</Button>
      </Link>
    </PagePlaceholder>
  )
}

export default NotFoundPage
