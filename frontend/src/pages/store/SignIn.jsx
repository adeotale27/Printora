import { Navigate } from "react-router-dom";
import { SignIn as ClerkSignIn, SignUp as ClerkSignUp } from "@clerk/react";
import { useCustomer } from "@/lib/customerAuth";
import { useSite } from "@/context/SiteContext";
import { MediaImg } from "@/components/store/MediaImg";
import { API } from "@/lib/api";

const Shell = ({ children }) => {
  const { content, settings } = useSite();
  return (
    <div className="grid min-h-[calc(100vh-4rem)] lg:grid-cols-2" data-testid="signin-page">
      <div className="relative hidden bg-cream lg:block"><MediaImg id={content.hero?.image_media_id} size="large" alt="" className="absolute inset-0 h-full w-full" /></div>
      <div className="flex flex-col items-center justify-center gap-8 px-4 py-12">
        <div className="max-w-sm text-center"><p className="eyebrow mb-3">{settings.brand_name}</p>
          <h1 className="font-serif text-4xl italic">Welcome to a world of thoughtful design.</h1>
          <p className="mt-3 text-sm text-charcoal/60">Sign in with Google or your email to explore the full collection and prices.</p></div>
        {children}
      </div>
    </div>
  );
};

export function SignInPage() {
  const { provider, signedIn, ready } = useCustomer();
  if (ready && signedIn) return <Navigate to="/shop" replace />;
  return (
    <Shell>
      {provider === "clerk" ? <ClerkSignIn routing="path" path="/sign-in" signUpUrl="/sign-up" withSignUp />
        : <a href={`${API}/auth/google/start`} className="btn-dark" data-testid="google-signin-modal-submit">Sign in with Google</a>}
    </Shell>
  );
}

export function SignUpPage() {
  const { provider } = useCustomer();
  if (provider !== "clerk") return <Navigate to="/sign-in" replace />;
  return <Shell><ClerkSignUp routing="path" path="/sign-up" signInUrl="/sign-in" /></Shell>;
}
