import {
    Sidebar,
    SidebarContent,
    SidebarFooter,
    SidebarGroup,
    SidebarGroupLabel,
    SidebarHeader,
    SidebarMenu,
    SidebarMenuButton,
    SidebarMenuItem,
} from "@/components/ui/sidebar"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "../ui/dropdown-menu"
import { ChevronDown } from "lucide-react"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { UserButton } from "@clerk/nextjs"
import Link from "next/link"

export function AppSidebar() {
    return (
        <Sidebar>
             <Link href="/">
            <SidebarHeader>
                <SidebarMenuButton>
                    <Avatar>
                        <AvatarImage src="https://github.com/shadcn.png" />
                        <AvatarFallback>CN</AvatarFallback>
                    </Avatar>
                    Shipost
                </SidebarMenuButton>
            </SidebarHeader>
            </Link>
            <SidebarContent>
                <SidebarGroup>
                    <SidebarGroupLabel>Repositories</SidebarGroupLabel>
                    <SidebarMenu>
                        <SidebarMenuItem>
                            <Link href="/">my-app</Link>
                        </SidebarMenuItem>
                        <SidebarMenuItem>
                           <Link href="/">portfolio</Link>
                        </SidebarMenuItem>
                        <SidebarMenuItem>
                            <Link href="/">shipost</Link>
                        </SidebarMenuItem>
                    </SidebarMenu>
                </SidebarGroup>
            </SidebarContent>
            <SidebarFooter >
                <UserButton />
            </SidebarFooter>
        </Sidebar>
    )
}