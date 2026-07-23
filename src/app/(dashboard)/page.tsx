import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { auth, clerkClient } from "@clerk/nextjs/server"
import Link from "next/link"

export default async function DashboardPage() {
    const { userId } = await auth.protect()
    const provider = "github"
    const client = await clerkClient()
    const tokenresponse = await client.users.getUserOauthAccessToken(userId, provider)
    const githubToken = tokenresponse.data[0].token
    const res = await fetch("https://api.github.com/user/repos?sort=updated&per_page=30",
        {
            headers: {
                Authorization: `Bearer ${githubToken}`,
                Accept: 'application/vnd.github+json'
            }
        }
    )
    const repos = await res.json()
    return (
        <div className="w-full">Dashboard
            <div className="flex flex-col gap-4 w-full">
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 p-6 w-full">{repos.map((repo: any) => (
                    <Link href={`${repo.full_name}`} key={repo.id}>
                        <Card className="w-full h-full">
                            <CardHeader>th
                                <CardTitle>{repo.name}</CardTitle>
                                <CardDescription>{repo.description || "No Description provided"}</CardDescription>
                            </CardHeader>
                        </Card>
                    </Link>
                ))}</div>
            </div>
        </div>
    )
}