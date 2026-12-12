package com.klk.familia;
import android.app.*;
import android.content.*;
import android.graphics.Color;
import android.os.*;
import android.view.*;
import android.widget.*;

public class KlkIncomingCallActivity extends Activity {
    private String id;
    private boolean choosing=false;
    private final Handler handler=new Handler(Looper.getMainLooper());
    private final Runnable check=new Runnable() {
        public void run() {
            if (!isRinging()) { finish(); return; }
            handler.postDelayed(this,350);
        }
    };
    private boolean isRinging() {
        android.content.SharedPreferences p=KlkIncomingMessagingService.prefs(this);
        return KlkIncomingMessagingService.valid(id) && id.equals(p.getString("ringId","")) &&
            p.getLong("deadline",0)>System.currentTimeMillis();
    }
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        if(Build.VERSION.SDK_INT>=27){setShowWhenLocked(true);setTurnScreenOn(true);}
        else getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED|WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        render(getIntent());
    }
    @Override protected void onNewIntent(Intent intent) {super.onNewIntent(intent);setIntent(intent);render(intent);}
    private void render(Intent intent) {
        handler.removeCallbacks(check);
        id=intent.getStringExtra("callId");
        if(!isRinging()){finish();return;}
        android.content.SharedPreferences p=KlkIncomingMessagingService.prefs(this);
        LinearLayout layout=new LinearLayout(this);layout.setOrientation(LinearLayout.VERTICAL);layout.setGravity(Gravity.CENTER);
        layout.setPadding(32,48,32,48);layout.setBackgroundColor(Color.rgb(37,23,53));
        TextView brand=new TextView(this);brand.setText("KLK Familia");brand.setTextColor(Color.rgb(222,192,255));brand.setTextSize(20);layout.addView(brand);
        TextView title=new TextView(this);title.setText(p.getBoolean("video",false)?"Videollamada entrante":"Llamada entrante");title.setTextSize(28);title.setTextColor(Color.WHITE);title.setGravity(Gravity.CENTER);title.setPadding(0,40,0,20);layout.addView(title);
        // The caller name is explicitly requested on the lock screen; no chats are exposed.
        TextView person=new TextView(this);person.setText(p.getString("caller","Contacto de KLK"));person.setGravity(Gravity.CENTER);person.setMaxLines(2);person.setEllipsize(android.text.TextUtils.TruncateAt.END);person.setTextColor(Color.WHITE);person.setTextSize(22);layout.addView(person);
        LinearLayout buttons=new LinearLayout(this);buttons.setGravity(Gravity.CENTER);buttons.setPadding(0,60,0,0);
        Button reject=new Button(this);reject.setText("Rechazar");reject.setTextColor(Color.WHITE);reject.setBackgroundTintList(android.content.res.ColorStateList.valueOf(0xffb83249));reject.setOnClickListener(v->choose("reject"));
        Button answer=new Button(this);answer.setText("Responder");answer.setTextColor(Color.WHITE);answer.setBackgroundTintList(android.content.res.ColorStateList.valueOf(0xff168047));answer.setOnClickListener(v->choose("answer"));
        buttons.addView(reject);buttons.addView(answer);layout.addView(buttons);setContentView(layout);
        handler.post(check);
        String command=intent.getStringExtra("command");if("answer".equals(command)||"reject".equals(command))choose(command);
    }
    private void choose(String command) {
        if(choosing||!isRinging())return;
        choosing=true;
        KeyguardManager k=getSystemService(KeyguardManager.class);
        if(Build.VERSION.SDK_INT>=26 && k.isKeyguardLocked()){
            k.requestDismissKeyguard(this,new KeyguardManager.KeyguardDismissCallback(){
                @Override public void onDismissSucceeded(){complete(command);}
                @Override public void onDismissCancelled(){choosing=false;}
                @Override public void onDismissError(){choosing=false;}
            });
        }else if(k.isKeyguardLocked()){choosing=false;return;}
        else complete(command);
    }
    private void complete(String command) {
        if(!isRinging()){finish();return;}
        android.content.SharedPreferences p=KlkIncomingMessagingService.prefs(this);
        p.edit().putString("pendingId",id).putString("pendingAction",command)
            .putString("pendingUid",p.getString("uid","")).putLong("pendingDeadline",p.getLong("deadline",0)).commit();
        KlkIncomingMessagingService.clear(this,id);
        startActivity(new Intent(this,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP));
        finish();
    }
    @Override protected void onDestroy(){handler.removeCallbacks(check);super.onDestroy();}
}
