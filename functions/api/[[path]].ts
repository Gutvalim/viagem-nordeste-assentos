import { handleApi } from "../../worker/index";

export const onRequest: PagesFunction<Env> = async (context) => {
  try {
    return await handleApi(context.request, context.env);
  } catch (err) {
    console.error(
      JSON.stringify({
        event: "api_error",
        path: new URL(context.request.url).pathname,
        method: context.request.method,
        error: err instanceof Error ? err.message : String(err),
      })
    );
    return new Response(
      JSON.stringify({ error: "Erro interno no servidor. Tente novamente." }),
      {
        status: 500,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store",
        },
      }
    );
  }
};
