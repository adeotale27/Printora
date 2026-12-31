import "@/App.css";
import { Component } from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";
import { CustomerAuthRoot } from "@/lib/customerAuth";
import { SiteProvider } from "@/context/SiteContext";
import { AdminGate } from "@/lib/adminAuth";
import { StoreLayout, RequireCustomer } from "@/components/store/StoreLayout";
import Home from "@/pages/store/Home";
import Shop from "@/pages/store/Shop";
import ProductDetail from "@/pages/store/ProductDetail";
import Sale from "@/pages/store/Sale";
import { About, Contact, Policy, Account, Journal, Article } from "@/pages/store/Pages";
import { SignInPage, SignUpPage } from "@/pages/store/SignIn";
import CustomPrintRequest from "@/pages/store/CustomPrintRequest";
import TrackCustomPrintRequest from "@/pages/store/TrackCustomPrintRequest";
import AdminLayout from "@/components/admin/AdminLayout";
import AdminLogin from "@/pages/admin/Login";
import Dashboard from "@/pages/admin/Dashboard";
import Products from "@/pages/admin/Products";
import ProductEditor from "@/pages/admin/ProductEditor";
import { Categories, Enquiries, Customers } from "@/pages/admin/People";
import CustomPrintRequests from "@/pages/admin/CustomPrintRequests";
import { Campaigns, Coupons } from "@/pages/admin/Promotions";
import { Journal as AdminJournal, Content, Settings } from "@/pages/admin/Site";
import { Audit, System, Releases } from "@/pages/admin/Ops";
import { api } from "@/lib/api";

class MonitoringErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error, info) {
    api.post("/public/monitoring/frontend-error", {
      name: error?.name || "FrontendError",
      message: error?.message || "An unexpected interface error occurred",
      path: window.location.pathname,
      stack: `${error?.stack || ""}\n${info?.componentStack || ""}`.slice(0, 4000),
    }).catch(() => {});
  }

  render() {
    if (this.state.failed) {
      return (
        <main className="flex min-h-screen items-center justify-center bg-ivory p-6 text-center" role="alert">
          <div className="max-w-md">
            <h1 className="font-serif text-4xl">Something went wrong.</h1>
            <p className="mt-4 text-sm text-charcoal/65">The issue has been reported. Please refresh or return to the homepage.</p>
            <button type="button" className="btn-dark mt-6" onClick={() => window.location.assign("/")}>Return home</button>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}

const P = (el) => <RequireCustomer>{el}</RequireCustomer>;

function App() {
  return (
    <MonitoringErrorBoundary>
      <BrowserRouter>
      <Routes>
        <Route
          element={
            <CustomerAuthRoot>
              <SiteProvider>
                <StoreLayout />
              </SiteProvider>
            </CustomerAuthRoot>
          }
        >
          <Route index element={<Home />} />
          <Route path="about" element={<About />} />
          <Route path="contact" element={<Contact />} />
          <Route path="request-a-print" element={<CustomPrintRequest />} />
          <Route path="track-request" element={<TrackCustomPrintRequest />} />
          <Route path="privacy" element={<Policy kind="privacy" />} />
          <Route path="terms" element={<Policy kind="terms" />} />
          <Route path="journal" element={<Journal />} />
          <Route path="journal/:slug" element={<Article />} />
          <Route path="sign-in/*" element={<SignInPage />} />
          <Route path="sign-up/*" element={<SignUpPage />} />
          <Route path="shop" element={<Shop />} />
          <Route path="sale" element={<Sale />} />
          <Route path="product/:slug" element={<ProductDetail />} />
          <Route path="account" element={P(<Account />)} />
          <Route path="*" element={<div className="container-x py-24 text-center" data-testid="not-found"><h1 className="font-serif text-4xl italic">Page not found</h1></div>} />
        </Route>
        <Route path="admin/login" element={<AdminLogin />} />
        <Route path="admin" element={<AdminGate><AdminLayout /></AdminGate>}>
          <Route index element={<Dashboard />} />
          <Route path="products" element={<Products />} />
          <Route path="products/:id" element={<ProductEditor />} />
          <Route path="categories" element={<Categories />} />
          <Route path="enquiries" element={<Enquiries />} />
          <Route path="custom-requests" element={<CustomPrintRequests />} />
          <Route path="customers" element={<Customers />} />
          <Route path="campaigns" element={<Campaigns />} />
          <Route path="coupons" element={<Coupons />} />
          <Route path="journal" element={<AdminJournal />} />
          <Route path="content" element={<Content />} />
          <Route path="settings" element={<Settings />} />
          <Route path="audit" element={<Audit />} />
          <Route path="system" element={<System />} />
          <Route path="releases" element={<Releases />} />
        </Route>
      </Routes>
      <Toaster position="top-center" />
      </BrowserRouter>
    </MonitoringErrorBoundary>
  );
}

export default App;
