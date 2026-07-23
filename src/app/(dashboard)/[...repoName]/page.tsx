
export default async function RepoPage({ params }: { params: Promise<{ repoName: string }> }) {
    const { repoName } = await params
    return <div>
        <p>"No merged PRs yet"</p>
    </div>
}