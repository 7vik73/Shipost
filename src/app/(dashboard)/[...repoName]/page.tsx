import { PRList } from "@/components/web/pr-list"

export default async function RepoPage({ params }: { params: Promise<{ repoName: string[] }> }) {
    const { repoName } = await params
    // Catch-all route — `owner/repo` arrives as ["owner", "repo"].
    const fullName = repoName.map((segment) => decodeURIComponent(segment)).join("/")

    return (
        <div className="flex flex-col gap-4 p-6 w-full">
            <h1 className="text-xl font-semibold">{fullName}</h1>
            <PRList repoName={fullName} />
        </div>
    )
}
