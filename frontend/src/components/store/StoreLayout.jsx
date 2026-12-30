import { Link, Navigate, Outlet, useLocation } from "react-router-dom";
import { useSite } from "@/context/SiteContext";
import { useCustomer } from "@/lib/customerAuth";
import { Header, Logo } from "./Header";

const Footer = () => {
  const { settings, content } = useSite();
  const social = Object.entries(settings.social || {}).filter(([, v]) => v);
  return (
    <footer className="mt-24 bg-charcoal text-ivory/80" data-testid="site-footer">
      <div className="container-x grid gap-10 py-14 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-3 text-ivory"><Logo /><p className="max-w-xs text-sm text-ivory/60">{content.footer?.text}</p></div>
        <div className="space-y-2 text-sm"><p className="eyebrow text-sand">Shop</p>
          {[["/shop", "Collection"], ["/sale", "Sale"], ["/journal", "Journal"], ["/request-a-print", "Request a print"]].map(([to, l]) => <Link key={to} to={to} className="block hover:text-white">{l}</Link>)}</div>
        <div className="space-y-2 text-sm"><p className="eyebrow text-sand">Studio</p>
          {[["/about", "About"], ["/contact", "Contact"], ["/privacy", "Privacy Policy"], ["/terms", "Terms"]].map(([to, l]) => <Link key={to} to={to} className="block hover:text-white">{l}</Link>)}</div>
        <div className="space-y-2 text-sm"><p className="eyebrow text-sand">Get in touch</p>
          {settings.email && <a href={`mailto:${settings.email}`} className="block hover:text-white">{settings.email}</a>}
          {settings.whatsapp_number && <a href={`https://wa.me/${settings.whatsapp_number.replace(/\D/g, "")}`} target="_blank" rel="noopener noreferrer" className="block hover:text-white">WhatsApp</a>}
          {social.map(([k, v]) => <a key={k} href={v} target="_blank" rel="noopener noreferrer" className="block capitalize hover:text-white">{k}</a>)}
        </div>
      </div>
      <div className="container-x border-t border-white/10 py-5 text-xs text-ivory/50">© {new Date().getFullYear()} {content.footer?.copyright || settings.brand_name}. All rights reserved.</div>
    </footer>
  );
};

export const StoreLayout = () => {
  const { settings } = useSite();
  if (settings.maintenance_mode) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-ivory p-8 text-center" data-testid="maintenance-page">
        <Logo /><h1 className="font-serif text-4xl italic">We'll be back shortly.</h1>
        <p className="text-charcoal/60">The studio is making a few improvements.</p>
      </div>
    );
  }
  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:bg-white focus:p-2">Skip to content</a>
      <Header />
      <main id="main" className="flex-1"><Outlet /></main>
      <Footer />
    </div>
  );
};

export const RequireCustomer = ({ children }) => {
  const { ready, signedIn } = useCustomer();
  const loc = useLocation();
  if (!ready) return <div className="container-x py-24" data-testid="auth-loading" />;
  if (!signedIn) return <Navigate to="/sign-in" replace state={{ from: loc.pathname }} />;
  return children;
};
