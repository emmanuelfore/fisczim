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
import { AuthPageLayout } from "@/pages/auth/AuthPageLayout";
import { apiFetch } from "@/lib/api";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { useState } from "react";
import { Link } from "wouter";

const forgotPasswordSchema = z.object({
  email: z.string().email("Please enter a valid email address"),
});

type ForgotPasswordForm = z.infer<typeof forgotPasswordSchema>;

export default function ForgotPasswordPage() {
  const { toast } = useToast();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);


  const form = useForm<ForgotPasswordForm>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: {
      email: "",
    },
  });

  async function onSubmit(data: ForgotPasswordForm) {
    setIsSubmitting(true);
    try {
      await apiFetch("/api/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify(data),
      });

      setIsSubmitted(true);
      toast({
        title: "Reset link sent",
        description:
          "If an account exists with this email, you will receive password reset instructions.",
      });
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Failed to send reset link",
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuthPageLayout>
      <div className="mb-8">
        <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-fs-cobalt">
          Password Reset
        </p>
        <h1 className="mt-2 font-display text-4xl font-extrabold tracking-tight text-fs-navy">
          Forgot password
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Enter your email address and we&apos;ll send you a link to reset your password.
        </p>
      </div>

      {isSubmitted ? (
        <div className="space-y-5">
          <div className="rounded-xl border border-fs-outline bg-fs-canvas p-4 text-sm font-medium text-fs-navy">
            Check your email for the reset link.
          </div>
          <Button
            asChild
            variant="outline"
            className="h-12 w-full rounded-full border-2 border-fs-cobalt font-bold text-fs-cobalt hover:bg-fs-tint"
          >
            <Link href="/auth">Back to Login</Link>
          </Button>
        </div>
      ) : (
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(onSubmit)}
            className="space-y-5"
          >
            <FormField
              control={form.control}
              name="email"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs font-bold uppercase tracking-wider text-fs-navy">
                    Email
                  </FormLabel>
                  <FormControl>
                    <Input
                      placeholder="Enter your email"
                      className="h-12 rounded-xl border-fs-field-border bg-fs-field px-4 text-fs-navy focus-visible:border-fs-cobalt focus-visible:bg-white focus-visible:ring-fs-cobalt/20"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <Button
              type="submit"
              className="h-12 w-full rounded-full bg-gradient-to-b from-fs-cobalt to-fs-hover text-[15px] font-bold text-white hover:shadow-lg hover:shadow-fs-cobalt/25"
              disabled={isSubmitting}
            >
              {isSubmitting ? "Sending..." : "Send Reset Link"}
              {!isSubmitting && <ArrowRight className="ml-2 h-4 w-4" />}
            </Button>
            <div className="pt-2 text-center">
              <Link
                href="/auth"
                className="inline-flex items-center gap-1.5 text-sm font-bold text-fs-cobalt hover:underline"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Login
              </Link>
            </div>
          </form>
        </Form>
      )}
    </AuthPageLayout>
  );
}
