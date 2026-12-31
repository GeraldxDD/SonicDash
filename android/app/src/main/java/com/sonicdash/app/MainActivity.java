package com.sonicdash.app;

import com.getcapacitor.BridgeActivity;
import android.os.Bundle;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(SharedDownloadsPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
