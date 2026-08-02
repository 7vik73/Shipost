"use client"

import { useConvexAuth, useQuery } from "convex/react"

import { Badge } from "@/components/ui/badge"
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { api } from "../../../convex/_generated/api"

const dateFormat = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
})

export function PRList({ repoName }: { repoName: string }) {
    const { isLoading: isAuthLoading, isAuthenticated } = useConvexAuth()
    // listByRepo throws for unauthenticated callers — hold the query until Clerk
    // has handed Convex an identity.
    const prs = useQuery(api.prs.listByRepo, isAuthenticated ? { repoName } : "skip")

    if (isAuthLoading || (isAuthenticated && prs === undefined)) {
        return (
            <div className="flex flex-col gap-4">
                {[0, 1, 2].map((i) => (
                    <Skeleton key={i} className="h-24 w-full" />
                ))}
            </div>
        )
    }

    if (!isAuthenticated) {
        return (
            <Card className="w-full">
                <CardHeader>
                    <CardTitle>Sign in to view pull requests</CardTitle>
                    <CardDescription>
                        Your session expired or is still connecting. Refresh the page to try
                        again.
                    </CardDescription>
                </CardHeader>
            </Card>
        )
    }

    // `published` PRs live on the publishing surface, not the dashboard.
    const visible = (prs ?? []).filter((pr) => pr.status !== "published")

    if (visible.length === 0) {
        return (
            <Card className="w-full">
                <CardHeader>
                    <CardTitle>No merged PRs yet</CardTitle>
                    <CardDescription>
                        Merged pull requests for {repoName} show up here automatically.
                    </CardDescription>
                </CardHeader>
            </Card>
        )
    }

    return (
        <div className="flex flex-col gap-4">
            {visible.map((pr) => (
                <Card key={pr._id} className="w-full">
                    <CardHeader>
                        <div className="flex w-full items-start justify-between gap-4">
                            <div className="flex flex-col gap-1">
                                <CardTitle>
                                    #{pr.prNumber} {pr.prTitle}
                                </CardTitle>
                                <CardDescription>
                                    Merged {dateFormat.format(new Date(pr.mergedAt))}
                                </CardDescription>
                            </div>
                            <Badge variant={pr.status === "generated" ? "default" : "secondary"}>
                                {pr.status}
                            </Badge>
                        </div>
                    </CardHeader>
                </Card>
            ))}
        </div>
    )
}
