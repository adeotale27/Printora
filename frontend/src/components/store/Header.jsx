import { Link, NavLink } from "react-router-dom";
import { useState } from "react";
import { House, Menu, Search, ShoppingBag, Tag, User, X } from "lucide-react";
import { useSite } from "@/context/SiteContext";
import { useCustomer } from "@/lib/customerAuth";
import { MediaImg } from "./MediaImg";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export const Logo = () => {
  const { settings } = useSite();
  return (
    <Link to="/" data-testid="navbar-brand-logo" className="flex items-center gap-2">
      {settings.logo_media_id ? <MediaImg id={settings.logo_media_id} size="thumb" alt={settings.brand_name} className="h-8 w-8 rounded" eager />
        : <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden><path d="M12 2 3 7v10l9 5 9-5V7z" /><path d="M3 7l9 5 9-5M12 12v10" /></svg>}
      <span className="font-display text-lg font-semibold tracking-tight">{settings.brand_name}</span>
    </Link>
  );
};

export const CurrencySelector = () => {
  const { currency, setCurrency } = useSite();
  if (currency.options.length < 2) return null;
  return (
    <Select value={currency.code} onValueChange={setCurrency}>
      <SelectTrigger data-testid="navbar-currency-selector" aria-label="Currency" className="h-9 w-[92px] rounded-full border-line bg-transparent text-xs">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {currency.options.map((o) => (
          <SelectItem key={o.code} value={o.code} data-testid={`currency-selector-option-${o.code.toLowerCase()}`}>{o.symbol.trim()} {o.code}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
};

const links = [["/", "Home"], ["/shop", "Shop"], ["/sale", "Sale"], ["/journal", "Journal"], ["/request-a-print", "Custom print"], ["/about", "About"], ["/contact", "Contact"]];
const mobileLinks = [
  ["/", "Home", House],
  ["/shop", "Shop", ShoppingBag],
  ["/sale", "Sale", Tag],
  ["/account", "Account", User],
];

export const MobileNavigation = () => (
  <nav aria-label="Mobile navigation" className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-ivory/95 px-3 pt-1.5 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden">
    <div className="mx-auto grid max-w-lg grid-cols-4">
      {mobileLinks.map(([to, label, Icon]) => (
        <NavLink key={to} to={to} end={to === "/"} data-testid={`mobile-tab-${label.toLowerCase()}`}
          className={({ isActive }) => `flex min-h-12 flex-col items-center justify-center gap-1 py-1 text-[10px] font-medium transition-colors ${isActive ? "text-charcoal" : "text-charcoal/55 hover:text-charcoal"}`}>
          <Icon className="h-5 w-5" aria-hidden="true" />
          <span>{label}</span>
        </NavLink>
      ))}
    </div>
  </nav>
);

export const Header = () => {
  const [open, setOpen] = useState(false);
  const { ready, signedIn, user } = useCustomer();
  const nav = (cls) => links.map(([to, label]) => (
    <NavLink key={to} to={to} end={to === "/"} onClick={() => setOpen(false)} data-testid={`nav-${label.toLowerCase().replace(/\s+/g, "-")}`}
      className={({ isActive }) => `${cls} ${isActive ? "text-charcoal" : "text-charcoal/60 hover:text-charcoal"} transition-colors`}>{label}</NavLink>
  ));
  return (
    <header data-testid="navbar-container" className="sticky top-0 z-40 border-b border-line bg-ivory/90 backdrop-blur-md">
      <div className="container-x flex h-16 items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button className="-ml-2 inline-flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-cream lg:hidden"
            aria-label={open ? "Close menu" : "Open menu"} aria-controls="mobile-primary-navigation" aria-expanded={open}
            data-testid="nav-mobile-toggle" onClick={() => setOpen(!open)}>
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
          <Logo />
        </div>
        <nav className="hidden items-center gap-8 text-sm lg:flex">{nav("")}</nav>
        <div className="flex items-center gap-2 sm:gap-3">
          <Link to="/shop" aria-label="Search products" data-testid="nav-search" className="hidden p-2 sm:block"><Search className="h-4 w-4" /></Link>
          <CurrencySelector />
          {ready && !signedIn && (
            <Link to="/sign-in" data-testid="navbar-google-signin-button" className="rounded-full bg-charcoal px-4 py-2 text-xs font-medium text-ivory">Sign in</Link>
          )}
          {ready && signedIn && (
            <div className="flex items-center gap-2" data-testid="navbar-user-avatar">
              <Link to="/account" aria-label="Account" className="p-1">{user?.avatar ? <img src={user.avatar} alt="" className="h-7 w-7 rounded-full" /> : <User className="h-4 w-4" />}</Link>
              <span className="hidden max-w-28 truncate text-xs sm:inline">{user?.name || user?.email}</span>
            </div>
          )}
        </div>
      </div>
      {open && <nav id="mobile-primary-navigation" className="container-x flex max-h-[calc(100dvh-4rem)] flex-col gap-2 overflow-y-auto border-t border-line py-4 text-base lg:hidden" data-testid="nav-mobile-menu">{nav("py-2")}</nav>}
    </header>
  );
};
