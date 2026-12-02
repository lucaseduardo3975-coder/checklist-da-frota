package br.com.paiva.checklist;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.net.http.SslError;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.SslErrorHandler;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;
import android.window.OnBackInvokedDispatcher;
import java.io.File;
import java.util.UUID;

/** Thin Android container: all fleet screens, authentication and data stay on the existing Site. */
public final class MainActivity extends Activity {
    private static final int PHOTO_REQUEST = 701;
    private WebView web;
    private ProgressBar progress;
    private LinearLayout errorPanel;
    private TextView errorText;
    private ValueCallback<Uri[]> fileCallback;
    private Uri cameraUri;
    private final Uri site = Uri.parse(BuildConfig.SITE_URL);

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.WHITE);
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets edges = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(edges.left, edges.top, edges.right, edges.bottom);
            } else view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(), insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets;
        });
        progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        root.addView(progress, new LinearLayout.LayoutParams(-1, 5));
        errorPanel = new LinearLayout(this);
        errorPanel.setOrientation(LinearLayout.VERTICAL);
        int padding = (int)(20 * getResources().getDisplayMetrics().density);
        errorPanel.setPadding(padding,padding,padding,padding);
        errorText = new TextView(this); errorText.setTextSize(16); errorPanel.addView(errorText);
        Button retry = new Button(this); retry.setText("Tentar novamente"); retry.setOnClickListener(v -> loadSite()); errorPanel.addView(retry);
        Button browser = new Button(this); browser.setText("Abrir no navegador"); browser.setOnClickListener(v -> external(site)); errorPanel.addView(browser);
        errorPanel.setVisibility(View.GONE); root.addView(errorPanel);
        web = new WebView(this); root.addView(web, new LinearLayout.LayoutParams(-1,0,1));
        setContentView(root);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setSafeBrowsingEnabled(true);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web,false);
        WebView.setWebContentsDebuggingEnabled(false);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (!request.isForMainFrame()) return false;
                if (sameSite(request.getUrl())) return false;
                external(request.getUrl()); return true;
            }
            @Override public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) {
                progress.setVisibility(View.VISIBLE); errorPanel.setVisibility(View.GONE);
            }
            @Override public void onPageFinished(WebView view, String url) {
                progress.setVisibility(View.GONE); CookieManager.getInstance().flush();
            }
            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if(request.isForMainFrame()) showError("Não foi possível abrir o sistema. Confira a conexão. O primeiro acesso precisa de internet. Os dados salvos no aplicativo continuam neste celular.");
            }
            @Override public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
                if(request.isForMainFrame() && response.getStatusCode() >= 400) showError("O sistema não está disponível para este acesso. Tente novamente ou peça ao administrador para verificar o endereço e a liberação de acesso.");
            }
            @Override public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
                handler.cancel(); showError("Não foi possível confirmar a segurança da conexão. Verifique a data do celular e tente novamente.");
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onProgressChanged(WebView view, int value) { progress.setProgress(value); }
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (!sameSite(Uri.parse(view.getUrl() == null ? "" : view.getUrl()))) return false;
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback; cameraUri = null;
                Intent gallery = new Intent(Intent.ACTION_GET_CONTENT);
                gallery.addCategory(Intent.CATEGORY_OPENABLE); gallery.setType("image/*");
                gallery.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"image/jpeg","image/png","image/webp"});
                Intent chooser = Intent.createChooser(gallery,"Adicionar foto");
                Intent camera = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
                if (camera.resolveActivity(getPackageManager()) != null) {
                    cameraUri = Uri.parse("content://br.com.paiva.checklist.photos/" + UUID.randomUUID() + ".jpg");
                    camera.putExtra(MediaStore.EXTRA_OUTPUT,cameraUri);
                    camera.setClipData(ClipData.newRawUri("Foto do checklist",cameraUri));
                    camera.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS,new Intent[]{camera});
                }
                try { startActivityForResult(chooser,PHOTO_REQUEST); }
                catch (ActivityNotFoundException error) { fileCallback.onReceiveValue(null); fileCallback=null; Toast.makeText(MainActivity.this,"Nenhum aplicativo disponível para escolher a foto.",Toast.LENGTH_LONG).show(); }
                return true;
            }
        });
        if (Build.VERSION.SDK_INT >= 33) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
        if (saved == null || web.restoreState(saved) == null) loadSite();
        File[] files = getCacheDir().listFiles();
        if(files != null) for(File file : files) if(file.getName().matches("[0-9a-f-]{36}\\.jpg") && file.lastModified()<System.currentTimeMillis()-86400000L) file.delete();
    }
    private boolean sameSite(Uri uri) { return "https".equals(uri.getScheme()) && site.getHost().equals(uri.getHost()) && uri.getPort()==site.getPort(); }
    private void loadSite() { errorPanel.setVisibility(View.GONE); web.loadUrl(site.buildUpon().appendQueryParameter("mobile","1").build().toString()); }
    private void showError(String message) { progress.setVisibility(View.GONE); errorText.setText(message); errorPanel.setVisibility(View.VISIBLE); }
    private void external(Uri uri) {
        if (!"https".equals(uri.getScheme()) && !"tel".equals(uri.getScheme()) && !"mailto".equals(uri.getScheme())) return;
        try { startActivity(new Intent(Intent.ACTION_VIEW,uri)); }
        catch (ActivityNotFoundException error) { Toast.makeText(this,"Não foi possível abrir o link.",Toast.LENGTH_LONG).show(); }
    }
    private void back() {
        if(web.canGoBack()) web.goBack();
        else new AlertDialog.Builder(this).setTitle("Sair do aplicativo?").setMessage("Se houver checklists pendentes, reabra o aplicativo com internet para concluir o envio.").setNegativeButton("Continuar",null).setPositiveButton("Sair",(dialog,which)->finish()).show();
    }
    @Override public void onBackPressed() { back(); }
    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request,result,data);
        if(request != PHOTO_REQUEST || fileCallback == null) return;
        Uri[] files = null;
        if(result == RESULT_OK) {
            Uri selected = data == null ? null : data.getData();
            if(selected != null && "content".equals(selected.getScheme()) && !"br.com.paiva.checklist.photos".equals(selected.getAuthority())) {
                String mime = getContentResolver().getType(selected);
                if(mime != null && (mime.equals("image/jpeg") || mime.equals("image/png") || mime.equals("image/webp"))) files = new Uri[]{selected};
            } else if(cameraUri != null && new File(getCacheDir(),cameraUri.getLastPathSegment()).length()>0) files = new Uri[]{cameraUri};
        }
        fileCallback.onReceiveValue(files); fileCallback=null;
        if(cameraUri != null) revokeUriPermission(cameraUri,Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
        cameraUri=null;
    }
    @Override protected void onSaveInstanceState(Bundle out) { web.saveState(out); super.onSaveInstanceState(out); }
    @Override protected void onPause() { CookieManager.getInstance().flush(); web.onPause(); super.onPause(); }
    @Override protected void onResume() { super.onResume(); if(web != null) web.onResume(); }
    @Override protected void onDestroy() { if(fileCallback != null) fileCallback.onReceiveValue(null); web.destroy(); super.onDestroy(); }
}
