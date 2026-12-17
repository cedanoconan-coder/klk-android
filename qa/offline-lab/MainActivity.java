package com.klk.familia.qa;

import android.app.Activity;
import android.app.AlertDialog;
import android.os.Bundle;
import android.graphics.Color;
import android.widget.*;
import android.view.View;
import java.util.HashSet;

public class MainActivity extends Activity {
  private boolean pending, accepted, transferred;
  private int user;
  private final HashSet<String> checks = new HashSet<>();
  private TextView state, group, result, count, history;
  private Button request, accept, transfer;
  private Spinner accounts;
  private final int purple=Color.rgb(128,81,188);
  private LinearLayout body;
  private TextView text(String value,int size){
    TextView v=new TextView(this);v.setText(value);v.setTextSize(size);v.setTextColor(Color.rgb(41,35,52));v.setPadding(0,10,0,10);body.addView(v);return v;
  }
  private Button button(String label,Runnable action){
    Button b=new Button(this);b.setText(label);b.setAllCaps(false);b.setOnClickListener(v->action.run());body.addView(b);return b;
  }
  private String account(){return new String[]{"A","B","C"}[user];}
  private void log(String message,String key){
    result.setText(message);
    if(key!=null&&checks.add(key))history.append("✓ "+message+"\n");
    render();
  }
  private void render(){
    state.setText("Cuenta "+account()+": "+(user==0&&pending?"Solicitud pendiente":"Activa"));
    group.setText(transferred?"Administrador B · Integrantes B y C · Historial conservado":"Administrador A · Integrantes A, B y C");
    request.setEnabled(user==0&&!pending);accept.setEnabled(user==1&&pending&&!accepted);transfer.setEnabled(user==1&&accepted&&!transferred);
    count.setText(checks.size()+" de 7 comprobaciones");
  }
  @Override public void onCreate(Bundle saved){
    super.onCreate(saved);
    ScrollView scroll=new ScrollView(this);body=new LinearLayout(this);body.setOrientation(LinearLayout.VERTICAL);body.setPadding(24,32,24,36);body.setBackgroundColor(Color.rgb(246,243,250));scroll.addView(body);setContentView(scroll);
    TextView title=text("KLK Familia Prueba",25);title.setTextColor(purple);
    text("SIMULACIÓN SIN CONEXIÓN. Cuentas ficticias. No accede a Firebase, Supabase ni a tus conversaciones. No sustituye KLK oficial.",15);
    text("Cuenta de prueba",19);
    accounts=new Spinner(this);
    ArrayAdapter<String> adapter=new ArrayAdapter<>(this,android.R.layout.simple_spinner_dropdown_item,new String[]{"A · Administrador original","B · Sucesor","C · Otro integrante"});
    accounts.setAdapter(adapter);body.addView(accounts);
    state=text("",16);
    request=button("Solicitar eliminación simulada",()->new AlertDialog.Builder(this).setTitle("¿Solicitar eliminación de prueba?").setMessage("No se eliminará ningún dato real.").setNegativeButton("Cancelar",(d,w)->log("Solicitud cancelada.","cancel")).setPositiveButton("Confirmar",(d,w)->{pending=true;log("Solicitud ficticia registrada.","request");}).show());
    text("Protecciones",19);
    button("Probar subida de foto",()->{if(user==0&&pending)log("Subida de A bloqueada.","upload");else log("Subida ficticia permitida para "+account(),pending&&user!=0?"other":null);});
    button("Probar copia de seguridad",()->{if(user==0&&pending)log("Nueva copia de A bloqueada.","backup");else log("Copia ficticia permitida para "+account(),pending&&user!=0?"other":null);});
    button("Probar mensaje",()->log(user==0&&pending?"La solicitud todavía no desactiva la cuenta.":"Mensaje ficticio entregado.",pending&&user!=0?"other":null));
    text("Grupo de prueba",19);group=text("",16);
    accept=button("Aceptar administración",()->{if(user==1&&pending&&!accepted){accepted=true;log("B aceptó. El grupo aún no cambió.",null);}});
    transfer=button("Simular transferencia",()->{if(user==1&&accepted&&!transferred){transferred=true;log("B y C conservan el historial.","transfer");}});
    button("Probar grupo cifrado",()->log("Transferencia cifrada bloqueada: rotación pendiente.","encrypted"));
    result=text("Selecciona una acción.",16);count=text("",18);history=text("",14);
    button("Reiniciar laboratorio",()->{pending=accepted=transferred=false;checks.clear();history.setText("");accounts.setSelection(0);user=0;log("Laboratorio reiniciado.",null);});
    text("Solo demuestra la interfaz y reglas simuladas; no certifica el borrado real.",13);
    accounts.setOnItemSelectedListener(new android.widget.AdapterView.OnItemSelectedListener(){public void onItemSelected(AdapterView<?> p,View v,int i,long id){user=i;render();}public void onNothingSelected(AdapterView<?> p){}});
    render();
  }
}
