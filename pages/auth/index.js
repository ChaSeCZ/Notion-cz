import { notionAuthRedirect } from '@/lib/server/notion-auth'

// Redirect from the server so neither the authorization code nor the exchange
// response is copied into page props or a client-side navigation.
export const getServerSideProps = async ({ query, res }) => ({
  redirect: {
    destination: await notionAuthRedirect(query, res),
    statusCode: 302
  }
})

export default function Auth() {
  return null
}
