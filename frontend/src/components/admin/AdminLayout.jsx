import { useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { LayoutDashboard, Package, Tags, Users, MessageSquare, ClipboardList, Percent, Ticket, BookOpen, FileText, Settings, History, Activity, Rocket, LogOut, Menu } from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { adminApi } from "@/lib/api";
import { useAdmin } from "@/lib/adminAuth";

const NAV = [
  ["", "Dashboard", LayoutDashboard, "dashboard"], ["products", "Products", Package, "products"], ["categories", "Categories", Tags, "categories"],
  ["enquiries", "Enquiries", MessageSquare, "enquiries"], ["custom-requests", "Custom print requests", ClipboardList, "custom-requests"], ["customers", "Customers", Users, "customers"], ["campaigns", "Sale campaigns", Percent, "campaigns"],
  ["coupons", "Coupons", Ticket, "coupons"], ["journal", "Journal", BookOpen, "journal"], ["content", "Pages & content", FileText, "content"],
  ["settings", "Settings", Settings, "settings"], ["audit", "Activity log", History, "audit"], ["system", "System health", Activity, "system"],
  ["releases", "Versions & deploys", Rocket, "releases"],
];

const Nav = ({ onNav }) => {
  const admin = useAdmin();
  const navigate = useNavigate();
  const logout = async () => { await adminApi.post("/auth/logout").catch(() => {}); navigate("/admin/login"); };
  return (
    <div className="flex h-full flex-col bg-ink text-cream" data-testid="admin-sidebar">
      <div className="px-6 py-6 font-display text-lg font-semibold">Printora <span className="text-xs font-normal text-sand">Admin</span></div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3">
        {NAV.map(([to, label, Icon, id]) => (
          <NavLink key={id} to={`/admin/${to}`} end={to === ""} onClick={onNav} data-testid={`admin-nav-${id}`}
            className={({ isActive }) => `flex items-center gap-3 rounded-md px-3 py-2.5 text-sm transition-colors ${isActive ? "bg-[#2D2E2B] text-white" : "text-cream/70 hover:bg-[#2D2E2B]/60 hover:text-white"}`}>
            <Icon className="h-4 w-4" />{label}
          </NavLink>
        ))}
      </nav>
      <div className="border-t border-white/10 p-4 text-xs text-cream/60">
        <p className="truncate" data-testid="admin-current-email">{admin.email}</p>
        <button onClick={logout} className="mt-3 flex items-center gap-2 text-cream/80 hover:text-white" data-testid="admin-logout-button"><LogOut className="h-4 w-4" /> Log out</button>
      </div>
    </div>
  );
};

export default function AdminLayout() {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex min-h-screen bg-ivory">
      <a href="#admin-main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded bg-white px-3 py-2 text-charcoal">Skip to admin content</a>
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 lg:block"><Nav /></aside>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="w-72 border-none p-0 [&>button]:text-white [&>button]:opacity-90"><SheetTitle className="sr-only">Admin navigation</SheetTitle><Nav onNav={() => setOpen(false)} /></SheetContent>
      </Sheet>
      <div className="min-w-0 flex-1">
        <div className="sticky top-0 z-30 flex items-center gap-3 border-b border-line bg-ivory/90 px-4 py-3 backdrop-blur lg:hidden">
          <button onClick={() => setOpen(true)} aria-label="Open admin menu" data-testid="admin-mobile-menu-button"><Menu className="h-5 w-5" /></button>
          <span className="font-display font-semibold">Printora Admin</span>
        </div>
        <main id="admin-main" tabIndex="-1" className="p-4 sm:p-6 lg:p-10"><Outlet /></main>
      </div>
    </div>
  );
}
