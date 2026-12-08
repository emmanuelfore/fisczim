import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { useToast } from "@/hooks/use-toast";
import { useBranding } from "@/hooks/use-branding";
import { apiFetch } from "@/lib/api";
import { ArrowRight, Eye, EyeOff, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Link, useLocation } from "wouter";

const resetPasswordSchema = z
  .object({
    newPassword: z.string().min(6, "Password must be at least 6 characters"),
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

type ResetPasswordForm = z.infer<typeof resetPasswordSchema>;

export default function ResetPasswordPage() {
  const { toast } = useToast();
  const { brand } = useBranding();
  const [, setLocation] = useLocation();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const lightSurfaceLogo = brand.loadingLogo || brand.logo;
  const darkSurfaceLogo = brand.logo;

  // Extract token from URL query params
  const searchParams = new URLSearchParams(window.location.search);
  const token = searchParams.get("token");

  const form = useForm<ResetPasswordForm>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: {
      newPassword: "",
      confirmPassword: "",
    },
  });

  async function onSubmit(data: ResetPasswordForm) {
    if (!token) {
      toast({
        title: "Error",
        description: "Invalid or missing reset token",
        variant: "destructive",
      });
      return;
    }

    setIsSubmitting(true);
    try {
      await apiFetch("/api/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({ token, newPassword: data.newPassword }),
      });

      toast({
        title: "Password updated",
        description:
          "Your password has been successfully reset. You can now login.",
      });

      // Redirect to login after short delay
      setTimeout(() => {
        setLocation("/auth");
      }, 2000);
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Failed to reset password",
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="grid min-h-screen w-full bg-white text-[#0B1340] antialiased lg:grid-cols-12">
      {/* Left Deep Navy Brand Panel */}
      <div className="relative hidden flex-col justify-between overflow-hidden bg-[#0B1340] p-12 text-white lg:col-span-5 lg:flex xl:col-span-6 xl:p-16">
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
          <div className="absolute -right-24 -top-24 h-96 w-96 rounded-full bg-[#0047FF]/30 blur-[110px]" />
          <div className="absolute -bottom-24 -right-24 h-56 w-56 rotate-45 bg-[#0047FF]" />
        </div>

        <div className="relative z-10">
          <Link href="/" className="inline-flex items-center">
            <img
              src={darkSurfaceLogo}
              alt={brand.name}
              className="h-9 w-auto object-contain"
            />
          </Link>
        </div>

        <div className="relative z-10 max-w-lg space-y-5">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-4 py-1.5 text-xs font-extrabold uppercase tracking-wider text-blue-100">
            <ShieldCheck className="h-3.5 w-3.5 text-[#5C9BFF]" />
            Secure Access
          </div>
          <h2 className="text-4xl font-extrabold leading-[1.12] tracking-tight text-white">
            {brand.heroTitle}
          </h2>
          <p className="text-base leading-relaxed text-blue-100/80">
            {brand.heroSubtitle}
          </p>
        </div>

        <div className="relative z-10 text-xs text-blue-200/70">
          © {new Date().getFullYear()} {brand.name}. All rights reserved.
        </div>
      </div>

      {/* Right Crisp White Open Form Panel */}
      <div className="flex flex-col justify-between bg-white px-6 py-8 sm:px-12 lg:col-span-7 lg:px-16 xl:col-span-6 xl:px-24">
        <div>
          <Link href="/" className="inline-flex items-center lg:invisible">
            <img
              src={lightSurfaceLogo}
              alt={brand.name}
              className="h-8 w-auto object-contain"
            />
          </Link>
        </div>

        <div className="mx-auto my-auto w-full max-w-[440px] py-10">
          {!token ? (
            <div className="space-y-5">
              <div>
                <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-red-600">
                  Error
                </p>
                <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-[#0B1340]">
                  Invalid Link
                </h1>
                <p className="mt-2 text-sm text-slate-600">
                  The password reset link is invalid or missing a token.
                </p>
              </div>
              <Button
                asChild
                variant="outline"
                className="h-12 w-full rounded-full border-2 border-[#0B1340] font-bold text-[#0B1340] hover:bg-[#0B1340] hover:text-white"
              >
                <Link href="/auth">Back to Login</Link>
              </Button>
            </div>
          ) : (
            <>
              <div className="mb-8">
                <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#0047FF]">
                  Security
                </p>
                <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-[#0B1340]">
                  Reset Password
                </h1>
                <p className="mt-2 text-sm text-slate-600">
                  Enter your new password below.
                </p>
              </div>

              <Form {...form}>
                <form
                  onSubmit={form.handleSubmit(onSubmit)}
                  className="space-y-5"
                >
                  <FormField
                    control={form.control}
                    name="newPassword"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-xs font-bold uppercase tracking-wider text-[#0B1340]">
                          New Password
                        </FormLabel>
                        <FormControl>
                          <div className="relative">
                            <Input
                              type={showPassword ? "text" : "password"}
                              placeholder="New password"
                              className="h-12 rounded-xl border-[#D6E4FF] bg-[#F8FAFF] pl-4 pr-11 text-[#0B1340] focus-visible:border-[#0047FF] focus-visible:bg-white focus-visible:ring-[#0047FF]/20"
                              {...field}
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword((v) => !v)}
                              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 transition-colors hover:text-[#0047FF]"
                              aria-label={showPassword ? "Hide password" : "Show password"}
                            >
                              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                            </button>
                          </div>
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="confirmPassword"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-xs font-bold uppercase tracking-wider text-[#0B1340]">
                          Confirm Password
                        </FormLabel>
                        <FormControl>
                          <Input
                            type="password"
                            placeholder="Confirm new password"
                            className="h-12 rounded-xl border-[#D6E4FF] bg-[#F8FAFF] px-4 text-[#0B1340] focus-visible:border-[#0047FF] focus-visible:bg-white focus-visible:ring-[#0047FF]/20"
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <Button
                    type="submit"
                    className="h-12 w-full rounded-full bg-[#0047FF] text-[15px] font-bold text-white shadow-lg shadow-[#0047FF]/25 hover:bg-[#0039CC]"
                    disabled={isSubmitting}
                  >
                    {isSubmitting ? "Resetting..." : "Reset Password"}
                    {!isSubmitting && <ArrowRight className="ml-2 h-4 w-4" />}
                  </Button>
                </form>
              </Form>
            </>
          )}
        </div>

        <div className="text-center text-xs text-slate-400 lg:text-left">
          <Link href="/" className="font-semibold text-[#0B1340]/70 hover:text-[#0047FF]">
            ← Back to {brand.name}
          </Link>
        </div>
      </div>
    </div>
  );
}
