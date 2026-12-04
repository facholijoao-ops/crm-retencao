"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { criarClienteNavegador } from "@/lib/supabase/client";
import { criarClienteLink } from "@/lib/supabase/client-link";

// Login padrão: e-mail e senha (não depende de e-mail chegar nem do limite de envios do Supabase).
// Alternativa: link/código por e-mail (OTP), para quem ainda não tem senha. O link cai em /auth/confirmar.
export function FormLogin() {
  const router = useRouter();
  const [etapa, setEtapa] = useState<"senha" | "email" | "codigo">("senha");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [codigo, setCodigo] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function enviarCodigo(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setAviso(null);
    setEnviando(true);
    // Cliente de fluxo implicit: o link vale em qualquer navegador (ver client-link.ts)
    const supabase = criarClienteLink();
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim().toLowerCase(),
      options: {
        shouldCreateUser: false,
        emailRedirectTo: `${window.location.origin}/auth/confirmar`,
      },
    });
    setEnviando(false);
    if (error) {
      // Mesma mensagem para e-mail não cadastrado: não revela quem tem conta
      if (error.status === 429)
        setErro("Muitas tentativas. Espere um minuto e tente de novo.");
      else
        setErro(
          "Não foi possível enviar o código. Confira o e-mail ou fale com a gerência.",
        );
      return;
    }
    setEtapa("codigo");
    setAviso(
      `Enviamos um e-mail para ${email.trim().toLowerCase()}. Clique no link do e-mail ou digite aqui o código, se ele vier com números.`,
    );
  }

  async function entrarComSenha(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setEnviando(true);
    const { error } = await criarClienteNavegador().auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password: senha,
    });
    setEnviando(false);
    if (error) {
      if (error.status === 429)
        setErro("Muitas tentativas. Espere um minuto e tente de novo.");
      else setErro("E-mail ou senha incorretos.");
      return;
    }
    router.replace("/");
    router.refresh();
  }

  async function confirmarCodigo(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setEnviando(true);
    const supabase = criarClienteNavegador();
    const { error } = await supabase.auth.verifyOtp({
      email: email.trim().toLowerCase(),
      token: codigo.trim(),
      type: "email",
    });
    setEnviando(false);
    if (error) {
      setErro(
        "Código inválido ou vencido. Confira os números ou peça um novo código.",
      );
      return;
    }
    router.replace("/");
    router.refresh();
  }

  return (
    <Card>
      <CardContent className="space-y-4">
        {aviso && <Alert variant="success">{aviso}</Alert>}
        {erro && <Alert variant="destructive">{erro}</Alert>}

        {etapa === "senha" ? (
          <form onSubmit={entrarComSenha} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">E-mail</Label>
              <Input
                id="email"
                type="email"
                inputMode="email"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="seu.nome@empresa.com.br"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="senha">Senha</Label>
              <Input
                id="senha"
                type="password"
                autoComplete="current-password"
                required
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
              />
            </div>
            <Button
              type="submit"
              size="lg"
              className="w-full"
              disabled={enviando}
            >
              {enviando ? "Entrando…" : "Entrar"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="w-full"
              onClick={() => {
                setErro(null);
                setEtapa("email");
              }}
            >
              Não tenho senha: receber link por e-mail
            </Button>
          </form>
        ) : etapa === "email" ? (
          <form onSubmit={enviarCodigo} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">E-mail</Label>
              <Input
                id="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="seu.nome@empresa.com.br"
              />
            </div>
            <Button
              type="submit"
              size="lg"
              className="w-full"
              disabled={enviando}
            >
              {enviando ? "Enviando…" : "Receber link por e-mail"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="w-full"
              onClick={() => {
                setErro(null);
                setEtapa("senha");
              }}
            >
              Entrar com senha
            </Button>
          </form>
        ) : (
          <form onSubmit={confirmarCodigo} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="codigo">Código</Label>
              <Input
                id="codigo"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6,8}"
                maxLength={8}
                required
                autoFocus
                value={codigo}
                onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ""))}
                className="text-center text-2xl tracking-[0.4em]"
                placeholder="000000"
              />
            </div>
            <Button
              type="submit"
              size="lg"
              className="w-full"
              disabled={enviando || codigo.length < 6}
            >
              {enviando ? "Entrando…" : "Entrar"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="w-full"
              onClick={() => {
                setEtapa("senha");
                setCodigo("");
                setAviso(null);
              }}
            >
              Usar outro e-mail
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
