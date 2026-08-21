#include <ESP8266WiFi.h>
#include <ESP8266WebServer.h>
#include <ESP8266HTTPClient.h> 
#include <WiFiClient.h>
#include <ArduinoJson.h> 
#include <NTPClient.h>
#include <WiFiUdp.h>
#include <MD_MAX72xx.h>
#include <SPI.h>
#include <WiFiManager.h>
#include <EEPROM.h>

long currentUtcOffset = -10800;

#define HARDWARE_TYPE MD_MAX72XX::FC16_HW 
#define CS_PIN D6 

int globalMaxDevices = 8;
MD_MAX72XX *mx; 
unsigned long lastAutonomousSlide = 0;
unsigned long lastPcCommand = 0; 
String unreadAlert = "";
ESP8266WebServer server(80);
WiFiUDP ntpUDP;
WiFiUDP discoveryUDP;
NTPClient timeClient(ntpUDP, "pool.ntp.org", currentUtcOffset, 60000);

// ==========================================
// MEMÓRIA PERMANENTE (EEPROM)
// ==========================================
struct ConfigStore {
  char magic[4];
  bool weatherEnabled;
  bool newsEnabled;
  uint16_t newsInterval;
  uint16_t cycleDuration;
  char apiKey[45];
  char lat[15];
  char lon[15];
  char cityName[30];
  bool showCity;
  bool showTemp;
  bool showDesc;
  bool clockSlide;
  bool showSeconds;
  uint16_t scrollSpeed;
  long utcOffset;
  bool showMinMax;
  char clockIcon[20];
  bool greetM_en; char greetM_txt[30];
  bool greetA_en; char greetA_txt[30]; 
  bool greetN_en; char greetN_txt[30];
  bool phrasesEnabled;
  bool randomPhrases;
  char phrase1[50];
  char phrase2[50];
  char phrase3[50];
  char phrase4[50];
  char phrase5[50];
  int maxDevices; 
};
ConfigStore savedConfig;

void loadConfig() {
  EEPROM.begin(512);
  EEPROM.get(0, savedConfig);
  if (String(savedConfig.magic) != "MB2") { 
    strcpy(savedConfig.magic, "MB2");
    savedConfig.maxDevices = 8; 
    strcpy(savedConfig.clockIcon, "relogio");
    savedConfig.showMinMax = true;
    savedConfig.weatherEnabled = false;
    savedConfig.newsEnabled = false;
    savedConfig.newsInterval = 30;
    savedConfig.clockSlide = true;
    savedConfig.showSeconds = true;
    savedConfig.scrollSpeed = 25;
    savedConfig.cycleDuration = 60;
    savedConfig.utcOffset = -10800;
    
    savedConfig.greetM_en = false; strcpy(savedConfig.greetM_txt, "");
    savedConfig.greetA_en = false; strcpy(savedConfig.greetA_txt, "");
    savedConfig.greetN_en = false; strcpy(savedConfig.greetN_txt, "");
    savedConfig.phrasesEnabled = false;
    savedConfig.randomPhrases = false;
    strcpy(savedConfig.phrase1, "");
    strcpy(savedConfig.phrase2, "");
    strcpy(savedConfig.phrase3, "");
    strcpy(savedConfig.phrase4, "");
    strcpy(savedConfig.phrase5, "");
    
    EEPROM.put(0, savedConfig);
    EEPROM.commit();
  }
}

void saveConfig() {
  EEPROM.put(0, savedConfig);
  EEPROM.commit();
}

String removeAccents(String s) {
  String out = "";
  for (unsigned int i = 0; i < s.length(); i++) {
    unsigned char c = s[i];
    if (c < 128) {
      out += (char)c;
    } else if (c == 0xC3) { 
      i++;
      if (i < s.length()) {
        unsigned char c2 = s[i];
        switch(c2) {
          case 0xA1: case 0x81: out += 'A'; break;
          case 0xA9: case 0x89: out += 'E'; break;
          case 0xAD: case 0x8D: out += 'I'; break;
          case 0xB3: case 0x93: out += 'O'; break;
          case 0xBA: case 0x9A: out += 'U'; break;
          case 0xA7: case 0x87: out += 'C'; break;
          case 0xA3: case 0x83: out += 'A'; break;
          case 0xB5: case 0x95: out += 'O'; break;
          case 0xAA: case 0x8A: out += 'E'; break;
          case 0xB4: case 0x94: out += 'O'; break;
          default: break;
        }
      }
    }
  }
  return out;
}

// ==========================================
// ALFABETO E ÍCONES 
// ==========================================
const byte font3x5[61][5] = {
  {B000,B000,B000,B000,B000}, {B010,B010,B010,B000,B010}, {B101,B101,B000,B000,B000}, {B101,B111,B101,B111,B101}, {B010,B111,B101,B111,B010}, {B101,B001,B010,B100,B101}, {B010,B101,B010,B101,B011}, {B010,B010,B000,B000,B000}, {B001,B010,B010,B010,B001}, {B100,B010,B010,B010,B100}, {B000,B101,B010,B101,B000}, {B000,B010,B111,B010,B000}, {B000,B000,B000,B010,B100}, {B000,B000,B111,B000,B000}, {B000,B000,B000,B000,B010}, {B001,B001,B010,B100,B100}, {B111,B101,B101,B101,B111}, {B010,B010,B010,B010,B010}, {B111,B001,B111,B100,B111}, {B111,B001,B111,B001,B111}, {B101,B101,B111,B001,B001}, {B111,B100,B111,B001,B111}, {B111,B100,B111,B101,B111}, {B111,B001,B010,B010,B010}, {B111,B101,B111,B101,B111}, {B111,B101,B111,B001,B111}, {B000,B010,B000,B010,B000}, {B000,B010,B000,B010,B100}, {B001,B010,B100,B010,B001}, {B000,B111,B000,B111,B000}, {B100,B010,B001,B010,B100}, {B111,B001,B010,B000,B010}, {B111,B101,B101,B001,B111}, {B111,B101,B111,B101,B101}, {B110,B101,B110,B101,B110}, {B111,B100,B100,B100,B111}, {B110,B101,B101,B101,B110}, {B111,B100,B111,B100,B111}, {B111,B100,B110,B100,B100}, {B111,B100,B101,B101,B111}, {B101,B101,B111,B101,B101}, {B111,B010,B010,B010,B111}, {B001,B001,B001,B101,B111}, {B101,B100,B110,B101,B101}, {B100,B100,B100,B100,B111}, {B101,B111,B101,B101,B101}, {B111,B101,B101,B101,B101}, {B111,B101,B101,B101,B111}, {B110,B101,B110,B100,B100}, {B111,B101,B101,B110,B011}, {B110,B101,B110,B101,B101}, {B111,B100,B111,B001,B111}, {B111,B010,B010,B010,B010}, {B101,B101,B101,B101,B111}, {B101,B101,B101,B010,B010}, {B101,B101,B101,B111,B101}, {B101,B101,B010,B101,B101}, {B101,B101,B010,B010,B010}, {B111,B001,B010,B100,B111},
};
const byte arrowUp5x5[5] = { B00100, B01110, B11111, B00100, B00100 };
const byte arrowDown5x5[5] = { B00100, B00100, B11111, B01110, B00100 };
const byte iconWpp5x5[5] = { B01110, B10001, B10101, B11001, B01110 };
const byte iconAlert8x8[8] = { 0x00, 0x7E, 0x42, 0x5A, 0x42, 0x7E, 0x40, 0x60 };
const byte clockFrames[8][8] = {
  {0x1C,0x22,0x41,0x4F,0x41,0x22,0x1C,0x00}, {0x1C,0x22,0x41,0x49,0x45,0x22,0x1C,0x00}, {0x1C,0x22,0x41,0x49,0x49,0x2A,0x1C,0x00}, {0x1C,0x22,0x41,0x49,0x51,0x22,0x1C,0x00}, 
  {0x1C,0x22,0x41,0x79,0x41,0x22,0x1C,0x00}, {0x1C,0x22,0x51,0x49,0x41,0x22,0x1C,0x00}, {0x1C,0x2A,0x49,0x49,0x41,0x22,0x1C,0x00}, {0x1C,0x22,0x45,0x49,0x41,0x22,0x1C,0x00}  
};
const byte iconMapPin[8] = { 0x1C, 0x3E, 0x36, 0x36, 0x3E, 0x1C, 0x08, 0x08 };
const byte iconSun[2][8] = { {0x24, 0x18, 0x3c, 0x7e, 0x7e, 0x3c, 0x18, 0x24}, {0x00, 0x24, 0x18, 0x3c, 0x3c, 0x18, 0x24, 0x00} };
const byte iconRain[2][8] = { {0x00, 0x3e, 0x7f, 0x7f, 0x08, 0x22, 0x00, 0x22}, {0x00, 0x3e, 0x7f, 0x7f, 0x22, 0x00, 0x22, 0x08} };
const byte iconCloud[2][8] = { {0x00, 0x00, 0x1c, 0x3e, 0x7f, 0x7f, 0x00, 0x00}, {0x00, 0x00, 0x1c, 0x3e, 0x7f, 0x7f, 0x00, 0x00} };
const byte iconHeart[8] = {0x00, 0x66, 0xFF, 0xFF, 0xFF, 0x7E, 0x3C, 0x18};
const byte iconPacman[4][8] = {
  {0x38, 0x44, 0x88, 0x90, 0x88, 0x44, 0x38, 0x00},
  {0x38, 0x44, 0x88, 0x91, 0x88, 0x44, 0x38, 0x00},
  {0x38, 0x44, 0x88, 0x92, 0x88, 0x44, 0x38, 0x00},
  {0x38, 0x44, 0x82, 0x8E, 0x8E, 0x44, 0x38, 0x00}
};
const byte iconGhost[14][8] = {
  {0x00, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80},
  {0x80, 0xc0, 0x40, 0xc0, 0xc0, 0xc0, 0xc0, 0x40},
  {0xc0, 0xe0, 0x20, 0x60, 0xe0, 0xe0, 0xe0, 0xa0},
  {0xe0, 0xf0, 0x90, 0xb0, 0xf0, 0xf0, 0xf0, 0x50},
  {0xf0, 0xf8, 0x48, 0x58, 0xf8, 0xf8, 0xf8, 0xa8},
  {0xf8, 0xfc, 0x24, 0xac, 0xfc, 0xfc, 0xfc, 0x54},
  {0x7c, 0xfe, 0x92, 0xd6, 0xfe, 0xfe, 0xfe, 0xaa},
  {0x3e, 0x7f, 0x49, 0x6b, 0x7f, 0x7f, 0x7f, 0x55},
  {0x1f, 0x3f, 0x24, 0x35, 0x3f, 0x3f, 0x3f, 0x2a},
  {0x0f, 0x1f, 0x12, 0x1a, 0x1f, 0x1f, 0x1f, 0x15},
  {0x07, 0x0f, 0x09, 0x0d, 0x0f, 0x0f, 0x0f, 0x0a},
  {0x03, 0x07, 0x04, 0x06, 0x07, 0x07, 0x07, 0x05},
  {0x01, 0x03, 0x02, 0x03, 0x03, 0x03, 0x03, 0x02},
  {0x00, 0x01, 0x01, 0x01, 0x01, 0x01, 0x01, 0x01}
};
const byte iconInvader[2][8] = { {0x18, 0x3C, 0x7E, 0xDB, 0xFF, 0x24, 0x5A, 0xA5}, {0x18, 0x3C, 0x7E, 0xDB, 0xFF, 0x5A, 0x81, 0x42} };
const byte iconDog[15][8] = {
  {0x00, 0x00, 0x01, 0x01, 0x00, 0x00, 0x00, 0x00},
  {0x00, 0x00, 0x03, 0x03, 0x00, 0x00, 0x00, 0x00},
  {0x00, 0x01, 0x07, 0x07, 0x01, 0x01, 0x01, 0x01},
  {0x00, 0x02, 0x0e, 0x0e, 0x03, 0x03, 0x06, 0x0a},
  {0x00, 0x04, 0x1c, 0x1c, 0x07, 0x07, 0x04, 0x04},
  {0x00, 0x08, 0x38, 0x38, 0x0f, 0x0f, 0x18, 0x29},
  {0x00, 0x10, 0x71, 0x71, 0x1f, 0x1f, 0x11, 0x11},
  {0x00, 0x20, 0xe1, 0xe2, 0x3e, 0x3e, 0x66, 0xaa},
  {0x00, 0x40, 0xc4, 0xc4, 0x7c, 0x7c, 0x44, 0x44},
  {0x00, 0x80, 0x84, 0x88, 0xf8, 0xf8, 0x98, 0xa8},
  {0x00, 0x00, 0x10, 0x10, 0xf0, 0xf0, 0x10, 0x10},
  {0x00, 0x00, 0x10, 0x20, 0xe0, 0xe0, 0x60, 0xa0},
  {0x00, 0x00, 0x40, 0x40, 0xc0, 0xc0, 0x40, 0x40},
  {0x00, 0x00, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80},
  {0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00}
};
const byte iconPong[22][8] = {
  {0x10, 0x80, 0x81, 0x81, 0x01, 0x00, 0x00, 0x00},
  {0x00, 0xa0, 0x81, 0x81, 0x01, 0x00, 0x00, 0x00},
  {0x00, 0x80, 0xc1, 0x81, 0x01, 0x00, 0x00, 0x00},
  {0x00, 0x80, 0x81, 0xa1, 0x01, 0x00, 0x00, 0x00},
  {0x00, 0x80, 0x80, 0x81, 0x11, 0x01, 0x00, 0x00},
  {0x00, 0x80, 0x80, 0x80, 0x01, 0x09, 0x01, 0x00},
  {0x00, 0x80, 0x80, 0x80, 0x00, 0x01, 0x05, 0x01},
  {0x00, 0x80, 0x80, 0x80, 0x00, 0x01, 0x01, 0x03},
  {0x00, 0x80, 0x80, 0x80, 0x01, 0x01, 0x03, 0x00},
  {0x00, 0x80, 0x80, 0x80, 0x01, 0x05, 0x01, 0x00},
  {0x80, 0x80, 0x80, 0x00, 0x09, 0x01, 0x01, 0x00},
  {0x80, 0x80, 0x80, 0x10, 0x01, 0x01, 0x01, 0x00},
  {0x80, 0x80, 0xa0, 0x00, 0x01, 0x01, 0x01, 0x00},
  {0x80, 0xc0, 0x80, 0x00, 0x01, 0x01, 0x01, 0x00},
  {0xa0, 0x80, 0x80, 0x00, 0x01, 0x01, 0x01, 0x00},
  {0x80, 0x90, 0x80, 0x00, 0x01, 0x01, 0x01, 0x00},
  {0x80, 0x80, 0x88, 0x00, 0x01, 0x01, 0x01, 0x00},
  {0x80, 0x80, 0x80, 0x05, 0x01, 0x01, 0x00, 0x00},
  {0x80, 0x80, 0x80, 0x01, 0x03, 0x01, 0x00, 0x00},
  {0x80, 0x80, 0x81, 0x03, 0x01, 0x00, 0x00, 0x00},
  {0x80, 0x80, 0x85, 0x01, 0x01, 0x00, 0x00, 0x00},
  {0x00, 0x80, 0x85, 0x81, 0x01, 0x00, 0x00, 0x00}
};
const byte iconTetris[118][8] = {
  {0x0c, 0x04, 0x04, 0x00, 0x00, 0x00, 0x00, 0x00},
  {0x00, 0x0c, 0x04, 0x04, 0x00, 0x00, 0x00, 0x00},
  {0x00, 0x00, 0x0c, 0x04, 0x04, 0x00, 0x00, 0x00},
  {0x00, 0x00, 0x00, 0x02, 0x0e, 0x00, 0x00, 0x00},
  {0x00, 0x00, 0x00, 0x00, 0x02, 0x0e, 0x00, 0x00},
  {0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x07, 0x00},
  {0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x07},
  {0x30, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x07},
  {0x30, 0x30, 0x00, 0x00, 0x00, 0x00, 0x01, 0x07},
  {0x00, 0x30, 0x30, 0x00, 0x00, 0x00, 0x01, 0x07},
  {0x00, 0x00, 0x30, 0x30, 0x00, 0x00, 0x01, 0x07},
  {0x00, 0x00, 0x00, 0x30, 0x30, 0x00, 0x01, 0x07},
  {0x00, 0x00, 0x00, 0x00, 0x30, 0x30, 0x01, 0x07},
  {0x00, 0x00, 0x00, 0x00, 0x00, 0x60, 0x61, 0x07},
  {0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0xc1, 0xc7},
  {0x0e, 0x00, 0x00, 0x00, 0x00, 0x00, 0xc1, 0xc7},
  {0x08, 0x0e, 0x00, 0x00, 0x00, 0x00, 0xc1, 0xc7},
  {0x00, 0x08, 0x0e, 0x00, 0x00, 0x00, 0xc1, 0xc7},
  {0x00, 0x00, 0x08, 0x0e, 0x00, 0x00, 0xc1, 0xc7},
  {0x00, 0x00, 0x00, 0x10, 0x1c, 0x00, 0xc1, 0xc7},
  {0x00, 0x00, 0x00, 0x00, 0x20, 0x38, 0xc1, 0xc7},
  {0x00, 0x00, 0x00, 0x00, 0x10, 0x10, 0xf1, 0xc7},
  {0x00, 0x00, 0x00, 0x00, 0x00, 0x10, 0xd1, 0xf7},
  {0x60, 0x00, 0x00, 0x00, 0x00, 0x10, 0xd1, 0xf7},
  {0xc0, 0x60, 0x00, 0x00, 0x00, 0x10, 0xd1, 0xf7},
  {0x00, 0x60, 0x30, 0x00, 0x00, 0x10, 0xd1, 0xf7},
  {0x00, 0x00, 0x30, 0x18, 0x00, 0x10, 0xd1, 0xf7},
  {0x00, 0x00, 0x00, 0x18, 0x0c, 0x10, 0xd1, 0xf7},
  {0x00, 0x00, 0x00, 0x00, 0x0c, 0x16, 0xd1, 0xf7},
  {0x00, 0x00, 0x00, 0x00, 0x04, 0x1c, 0xd9, 0xf7},
  {0x00, 0x00, 0x00, 0x00, 0x00, 0x14, 0xdd, 0xff},
  {0x00, 0x00, 0x00, 0x00, 0x00, 0x14, 0xdd, 0x00},
  {0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x14, 0xdd},
  {0x1e, 0x00, 0x00, 0x00, 0x00, 0x00, 0x14, 0xdd},
  {0x00, 0x1e, 0x00, 0x00, 0x00, 0x00, 0x14, 0xdd},
  {0x00, 0x00, 0x1e, 0x00, 0x00, 0x00, 0x14, 0xdd},
  {0x00, 0x04, 0x04, 0x04, 0x04, 0x00, 0x14, 0xdd},
  {0x00, 0x00, 0x02, 0x02, 0x02, 0x02, 0x14, 0xdd},
  {0x00, 0x00, 0x00, 0x02, 0x02, 0x02, 0x16, 0xdd},
  {0x00, 0x00, 0x00, 0x00, 0x02, 0x02, 0x16, 0xdf},
  {0x06, 0x00, 0x00, 0x00, 0x02, 0x02, 0x16, 0xdf},
  {0x03, 0x06, 0x00, 0x00, 0x02, 0x02, 0x16, 0xdf},
  {0x00, 0x03, 0x06, 0x00, 0x02, 0x02, 0x16, 0xdf},
  {0x00, 0x00, 0x06, 0x0c, 0x02, 0x02, 0x16, 0xdf},
  {0x00, 0x00, 0x00, 0x0c, 0x1a, 0x02, 0x16, 0xdf},
  {0x00, 0x00, 0x00, 0x10, 0x1a, 0x0a, 0x16, 0xdf},
  {0x00, 0x00, 0x00, 0x00, 0x12, 0x1a, 0x1e, 0xdf},
  {0x10, 0x00, 0x00, 0x00, 0x12, 0x1a, 0x1e, 0xdf},
  {0x10, 0x10, 0x00, 0x00, 0x12, 0x1a, 0x1e, 0xdf},
  {0x18, 0x10, 0x10, 0x00, 0x12, 0x1a, 0x1e, 0xdf},
  {0x00, 0x0c, 0x08, 0x08, 0x12, 0x1a, 0x1e, 0xdf},
  {0x00, 0x00, 0x06, 0x04, 0x16, 0x1a, 0x1e, 0xdf},
  {0x00, 0x00, 0x00, 0x06, 0x16, 0x1e, 0x1e, 0xdf},
  {0x1e, 0x00, 0x00, 0x06, 0x16, 0x1e, 0x1e, 0xdf},
  {0x00, 0x0f, 0x00, 0x06, 0x16, 0x1e, 0x1e, 0xdf},
  {0x01, 0x01, 0x01, 0x07, 0x16, 0x1e, 0x1e, 0xdf},
  {0x00, 0x01, 0x01, 0x07, 0x17, 0x1e, 0x1e, 0xdf},
  {0x00, 0x00, 0x01, 0x07, 0x17, 0x1f, 0x1e, 0xdf},
  {0x00, 0x00, 0x00, 0x07, 0x17, 0x1f, 0x1f, 0xdf},
  {0x10, 0x00, 0x00, 0x07, 0x17, 0x1f, 0x1f, 0xdf},
  {0x70, 0x10, 0x00, 0x07, 0x17, 0x1f, 0x1f, 0xdf},
  {0x00, 0xe0, 0x20, 0x07, 0x17, 0x1f, 0x1f, 0xdf},
  {0x00, 0x00, 0xe0, 0x27, 0x17, 0x1f, 0x1f, 0xdf},
  {0x00, 0x00, 0x00, 0xe7, 0x37, 0x1f, 0x1f, 0xdf},
  {0x00, 0x00, 0x00, 0x07, 0xf7, 0x3f, 0x1f, 0xdf},
  {0x00, 0x00, 0x00, 0x07, 0x17, 0xff, 0x3f, 0xdf},
  {0x00, 0x00, 0x00, 0x07, 0x17, 0x1f, 0xff, 0xff},
  {0x00, 0x00, 0x00, 0x07, 0x17, 0x1f, 0x00, 0x00},
  {0x00, 0x00, 0x00, 0x00, 0x07, 0x17, 0x1f, 0x00},
  {0x00, 0x00, 0x00, 0x00, 0x00, 0x07, 0x17, 0x1f},
  {0x18, 0x00, 0x00, 0x00, 0x00, 0x07, 0x17, 0x1f},
  {0x18, 0x18, 0x00, 0x00, 0x00, 0x07, 0x17, 0x1f},
  {0x00, 0x18, 0x18, 0x00, 0x00, 0x07, 0x17, 0x1f},
  {0x00, 0x00, 0x30, 0x30, 0x00, 0x07, 0x17, 0x1f},
  {0x00, 0x00, 0x00, 0x60, 0x60, 0x07, 0x17, 0x1f},
  {0x00, 0x00, 0x00, 0x00, 0xc0, 0xc7, 0x17, 0x1f},
  {0x00, 0x00, 0x00, 0x00, 0x00, 0xc7, 0xd7, 0x1f},
  {0x00, 0x00, 0x00, 0x00, 0x00, 0x07, 0xd7, 0xdf},
  {0x30, 0x00, 0x00, 0x00, 0x00, 0x07, 0xd7, 0xdf},
  {0x18, 0x30, 0x00, 0x00, 0x00, 0x07, 0xd7, 0xdf},
  {0x00, 0x18, 0x30, 0x00, 0x00, 0x07, 0xd7, 0xdf},
  {0x00, 0x00, 0x18, 0x30, 0x00, 0x07, 0xd7, 0xdf},
  {0x00, 0x00, 0x00, 0x18, 0x30, 0x07, 0xd7, 0xdf},
  {0x00, 0x00, 0x00, 0x10, 0x18, 0x0f, 0xd7, 0xdf},
  {0x00, 0x00, 0x00, 0x00, 0x10, 0x1f, 0xdf, 0xdf},
  {0x40, 0x00, 0x00, 0x00, 0x10, 0x1f, 0xdf, 0xdf},
  {0x40, 0x40, 0x00, 0x00, 0x10, 0x1f, 0xdf, 0xdf},
  {0xc0, 0x40, 0x40, 0x00, 0x10, 0x1f, 0xdf, 0xdf},
  {0x00, 0xc0, 0x40, 0x40, 0x10, 0x1f, 0xdf, 0xdf},
  {0x00, 0x00, 0xc0, 0x40, 0x50, 0x1f, 0xdf, 0xdf},
  {0x00, 0x00, 0x00, 0x60, 0x30, 0x3f, 0xdf, 0xdf},
  {0x00, 0x00, 0x00, 0x00, 0x70, 0x3f, 0xff, 0xdf},
  {0x00, 0x00, 0x00, 0x00, 0x10, 0x7f, 0xff, 0xff},
  {0x00, 0x00, 0x00, 0x00, 0x10, 0x7f, 0x00, 0x00},
  {0x00, 0x00, 0x00, 0x00, 0x00, 0x10, 0x7f, 0x00},
  {0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x10, 0x7f},
  {0x06, 0x00, 0x00, 0x00, 0x00, 0x00, 0x10, 0x7f},
  {0x04, 0x06, 0x00, 0x00, 0x00, 0x00, 0x10, 0x7f},
  {0x04, 0x04, 0x06, 0x00, 0x00, 0x00, 0x10, 0x7f},
  {0x00, 0x08, 0x08, 0x0c, 0x00, 0x00, 0x10, 0x7f},
  {0x00, 0x00, 0x10, 0x10, 0x18, 0x00, 0x10, 0x7f},
  {0x00, 0x00, 0x00, 0x38, 0x20, 0x00, 0x10, 0x7f},
  {0x00, 0x00, 0x00, 0x00, 0x70, 0x40, 0x10, 0x7f},
  {0x00, 0x00, 0x00, 0x00, 0x00, 0xe0, 0x90, 0x7f},
  {0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0xf0, 0xff},
  {0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0xf0, 0x00},
  {0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0xf0},
  {0x10, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0xf0},
  {0x10, 0x10, 0x00, 0x00, 0x00, 0x00, 0x00, 0xf0},
  {0x10, 0x10, 0x10, 0x00, 0x00, 0x00, 0x00, 0xf0},
  {0x10, 0x10, 0x10, 0x10, 0x00, 0x00, 0x00, 0xf0},
  {0x00, 0x08, 0x08, 0x08, 0x08, 0x00, 0x00, 0xf0},
  {0x00, 0x00, 0x04, 0x04, 0x04, 0x04, 0x00, 0xf0},
  {0x00, 0x00, 0x00, 0x02, 0x02, 0x02, 0x02, 0xf0},
  {0x00, 0x00, 0x00, 0x00, 0x00, 0x0f, 0x00, 0xf0},
  {0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x0f, 0xf0},
  {0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0xff},
  {0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00}
};
const byte iconWater[4][8] = { {0x00, 0x00, 0x00, 0x00, 0x44, 0xAA, 0x11, 0x00}, {0x00, 0x00, 0x00, 0x00, 0x22, 0x55, 0x88, 0x00}, {0x00, 0x00, 0x00, 0x00, 0x11, 0xAA, 0x44, 0x00}, {0x00, 0x00, 0x00, 0x00, 0x88, 0x55, 0x22, 0x00} };
const byte iconSkull[2][8] = { {0x3C, 0x42, 0xA5, 0x81, 0x5A, 0x24, 0x24, 0x00}, {0x3C, 0x42, 0xA5, 0x81, 0x5A, 0x00, 0x24, 0x24} };
const byte iconSmile[1][8] = { {0x3C, 0x42, 0xA5, 0x81, 0xA5, 0x99, 0x42, 0x3C} };

// ==========================================
// CLASSE SMART MATRIX
// ==========================================
class SmartMatrix {
  private:
    String currentMode; 
    bool isPcDriven = true;
    struct CycleData {
      String wCity, wTemp, wDesc, wIcon, wMinMax;
      String greeting;
      String news;
      String phrase;
      String alert;
    } cycleData;
    String moduleQueue[5];
    int queueCount = 0;
    int currentQueueIndex = 0;
    bool isProcessingCycle = false;
    unsigned long lastAnimTime;
    int currentFrame;
    int oldDigits[6] = {-1, -1, -1, -1, -1, -1};
    String playlist[10];
    int playlistCount;
    int currentPlayIndex;
    unsigned long slideTimer;
    String weatherIconCode;
    int clipLeft = 0; 

    int getCenteredX(String s) {
      if (s.length() == 0) return 0;
      int strWidth = 0;
      for(unsigned int i = 0; i < s.length(); i++) {
        if (s[i] == '[') {
          if (i > 0) strWidth += 2;
          strWidth += 6;
        }
        else if (s[i] == ']') strWidth += 6;
        else strWidth += 4;
      }
      strWidth -= 1;
      int maxWidth = globalMaxDevices * 8;
      if (currentMode == "boot" || currentMode == "phrase" || currentMode == "ap_mode" || currentMode == "greeting") {
        if (strWidth > maxWidth) return maxWidth;
        return (maxWidth - strWidth) / 2;   
      }
      if (strWidth > (maxWidth - 11)) return maxWidth;
      return 11 + ((maxWidth - 11) - strWidth) / 2;
    }

    void drawSprite(const byte sprite[8], int xOffset = 0) {
      for (int r = 0; r < 8; r++) {
        for (int c = 0; c < 8; c++) {
          if (sprite[r] & (1 << (7 - c))) drawPixel(c + xOffset, r, true);
        }
      }
    }

    void drawSelectedClockIcon() {
      unsigned long now = millis(); 

      // Pisca a notificação de WhatsApp por 1.5s após 5s de relógio
      if (unreadAlert != "" && (now % 6500) >= 5000) { 
        drawSprite(iconAlert8x8); 
        return; 
      }
      
      String icon = String(savedConfig.clockIcon);
      
      if (icon == "coracao") { drawSprite(iconHeart); } 
      else if (icon == "pacman") {
        if (now - lastAnimTime > 150) { lastAnimTime = now; currentFrame = (currentFrame + 1) % 4; }
        drawSprite(iconPacman[currentFrame]);
      }
      else if (icon == "invader") {
        if (now - lastAnimTime > 400) { lastAnimTime = now; currentFrame = (currentFrame + 1) % 2; }
        drawSprite(iconInvader[currentFrame]);
      }
      else if (icon == "dog") {
        if (now - lastAnimTime > 200) { lastAnimTime = now; currentFrame = (currentFrame + 1) % 15; }
        drawSprite(iconDog[currentFrame]);
      }
      else if (icon == "pong") { 
        if (now - lastAnimTime > 120) { lastAnimTime = now; currentFrame = (currentFrame + 1) % 22; }
        drawSprite(iconPong[currentFrame]);
      }
      else if (icon == "ghost") {
        if (now - lastAnimTime > 150) { lastAnimTime = now; currentFrame = (currentFrame + 1) % 14; }
        drawSprite(iconGhost[currentFrame]);
      }
      else if (icon == "tetris") {
        if (now - lastAnimTime > 200) { lastAnimTime = now; currentFrame = (currentFrame + 1) % 118; }
        drawSprite(iconTetris[currentFrame]);
      }
      else if (icon == "water") {
        if (now - lastAnimTime > 300) { lastAnimTime = now; currentFrame = (currentFrame + 1) % 4; }
        drawSprite(iconWater[currentFrame]);
      }
      else if (icon == "skull") {
        if (now - lastAnimTime > 400) { lastAnimTime = now; currentFrame = (currentFrame + 1) % 2; }
        drawSprite(iconSkull[currentFrame]);
      }
      else if (icon == "smile") { 
        currentFrame = 0; 
        drawSprite(iconSmile[currentFrame]);
      }
      else {
        if (now - lastAnimTime > 150) { lastAnimTime = now; currentFrame = (currentFrame + 1) % 8; }
        drawSprite(clockFrames[currentFrame]);
      }
    }

    void drawWeatherIcon() {
      if (currentPlayIndex == 1 && savedConfig.showCity) { 
        drawSprite(iconMapPin);
      } else {
        if (millis() - lastAnimTime > 500) {
          lastAnimTime = millis();
          currentFrame = (currentFrame + 1) % 2;
        }
        if (weatherIconCode.indexOf("01") >= 0 || weatherIconCode.indexOf("02") >= 0) drawSprite(iconSun[currentFrame]);
        else if (weatherIconCode.indexOf("09") >= 0 || weatherIconCode.indexOf("10") >= 0 || weatherIconCode.indexOf("11") >= 0) drawSprite(iconRain[currentFrame]);
        else drawSprite(iconCloud[currentFrame]);
      }
    }

  public:
    void slideTransition(String strOut, String strIn) {
      clipLeft = (currentMode == "phrase" || currentMode == "boot" || currentMode == "ap_mode" || currentMode == "greeting") ? 0 : 11;
      int outX = getCenteredX(strOut);
      int inX = getCenteredX(strIn);
      for (int offset = 0; offset <= 7; offset++) {
        mx->control(MD_MAX72XX::UPDATE, MD_MAX72XX::OFF);
        mx->clear();
        clipLeft = 0; 
        if (currentMode == "weather") drawWeatherIcon();
        clipLeft = (currentMode == "phrase" || currentMode == "boot" || currentMode == "ap_mode" || currentMode == "greeting") ? 0 : 11;
        
        if (strOut != "") drawString(outX, 1 + offset, strOut);
        if (strIn != "")  drawString(inX, -6 + offset, strIn);
        clipLeft = 0;

        mx->control(MD_MAX72XX::UPDATE, MD_MAX72XX::ON);
        delay(30);
      }
    }

    void bootTransition(String strOut, String strIn) {
      currentMode = "boot";
      slideTransition(strOut, strIn);
    }

    SmartMatrix() { currentMode = "clock"; currentFrame = 0; }

    void drawConnecting(int progress) {
      mx->control(MD_MAX72XX::UPDATE, MD_MAX72XX::OFF);
      mx->clear();
      String txt = "CONECTANDO";
      clipLeft = 0;
      drawString(getCenteredX(txt), 1, txt);
      int maxP = (globalMaxDevices * 8) - 1;
      if (progress > maxP) progress = maxP;
      for (int i = 0; i <= progress; i++) {
        drawPixel(i, 7, true);
      }
      mx->control(MD_MAX72XX::UPDATE, MD_MAX72XX::ON);
    }

    void startAPMode() {
      playlistCount = 0;
      playlist[playlistCount++] = "REDE NAO ENCONTRADA";
      playlist[playlistCount++] = "CONECTE NO WIFI:";
      playlist[playlistCount++] = "Painel_Matrix";
      playlist[playlistCount++] = "ABRA O NAVEGADOR:";
      playlist[playlistCount++] = "192.168.4.1";
      playlist[playlistCount++] = "E CONFIGURE A REDE";
      currentMode = "ap_mode"; currentPlayIndex = 0;
      slideTimer = millis() - 3000; isProcessingCycle = false;
    }

    void cancelCycle() { isProcessingCycle = false; }

    bool isCycleAutonomous = false; 

    void startMegaCycle(DynamicJsonDocument& doc) {
      queueCount = 0;
      currentQueueIndex = 0;
      isProcessingCycle = true;
      isCycleAutonomous = false; 

      if (doc.containsKey("greeting")) {
        cycleData.greeting = doc["greeting"]["text"].as<String>();
        moduleQueue[queueCount++] = "greeting";
      }
      if (doc.containsKey("weather")) {
        cycleData.wCity = doc["weather"]["city"].as<String>();
        cycleData.wTemp = doc["weather"]["temp"].as<String>();
        cycleData.wDesc = doc["weather"]["desc"].as<String>(); cycleData.wIcon = doc["weather"]["icon"].as<String>();
        cycleData.wMinMax = doc["weather"]["minMax"].as<String>();
        moduleQueue[queueCount++] = "weather";
      }
      if (doc.containsKey("news")) {
        cycleData.news = doc["news"]["text"].as<String>();
        moduleQueue[queueCount++] = "news";
      }
      if (doc.containsKey("phrase")) {
        cycleData.phrase = doc["phrase"]["text"].as<String>();
        moduleQueue[queueCount++] = "phrase";
      }
      playNextInQueue();
    }

    void startAutonomousCycle(int currentHour, String autoTemp, String autoDesc, String autoIcon, String autoMinMax, String aNews) {
      queueCount = 0;
      currentQueueIndex = 0;
      isProcessingCycle = true;
      isCycleAutonomous = true; 

      String greetingMsg = "";
      if (currentHour >= 0 && currentHour < 12 && savedConfig.greetM_en) {
        greetingMsg = "BOM DIA " + String(savedConfig.greetM_txt);
      } else if (currentHour >= 12 && currentHour < 18 && savedConfig.greetA_en) {
        greetingMsg = "BOA TARDE " + String(savedConfig.greetA_txt);
      } else if (currentHour >= 18 && currentHour <= 23 && savedConfig.greetN_en) {
        greetingMsg = "BOA NOITE " + String(savedConfig.greetN_txt);
      }
      
      if (greetingMsg != "") {
        cycleData.greeting = removeAccents(greetingMsg);
        cycleData.greeting.toUpperCase();
        moduleQueue[queueCount++] = "greeting";
      }

      if (savedConfig.weatherEnabled) {
        String cCity = savedConfig.showCity ? removeAccents(String(savedConfig.cityName)) : "";
        String cTemp = savedConfig.showTemp ? autoTemp : "";
        String cDesc = savedConfig.showDesc ? autoDesc : "";
        String cMinMax = savedConfig.showMinMax ? autoMinMax : "";
        
        if (cCity != "" || cTemp != "") {
          cycleData.wCity = cCity;
          cycleData.wTemp = cTemp;
          cycleData.wDesc = cDesc; cycleData.wIcon = autoIcon;
          cycleData.wMinMax = cMinMax;
          moduleQueue[queueCount++] = "weather";
        }
      }

      if (savedConfig.newsEnabled && aNews != "") {
        cycleData.news = aNews;
        moduleQueue[queueCount++] = "news";
      }

      if (savedConfig.phrasesEnabled) {
        String available[5];
        int pCount = 0;
        if (strlen(savedConfig.phrase1) > 0) available[pCount++] = "phrase1";
        if (strlen(savedConfig.phrase2) > 0) available[pCount++] = "phrase2";
        if (strlen(savedConfig.phrase3) > 0) available[pCount++] = "phrase3";
        if (strlen(savedConfig.phrase4) > 0) available[pCount++] = "phrase4";
        if (strlen(savedConfig.phrase5) > 0) available[pCount++] = "phrase5";

        if (pCount > 0) {
          static int lastPIdx = 0; 
          if (savedConfig.randomPhrases) {
            lastPIdx = random(0, pCount);
          } else {
            if (lastPIdx >= pCount) lastPIdx = 0;
          }
          moduleQueue[queueCount++] = available[lastPIdx];
          if (!savedConfig.randomPhrases) lastPIdx++;
        }
      }

      // ==========================================
      // NOTIFICAÇÃO MOVIDA PARA O FINAL DO CICLO!
      // ==========================================
      if (unreadAlert != "") {
        cycleData.alert = unreadAlert;
        moduleQueue[queueCount++] = "alert";
      }

      if (queueCount > 0) playNextInQueue();
      else { isProcessingCycle = false; startClock(); }
    }

    void startGreeting(String text, bool pc = true) {
      playlistCount = 0;
      String base = "";
      String comp = "";
      
      if (text.startsWith("BOM DIA")) { base = "BOM DIA"; comp = text.substring(7); }
      else if (text.startsWith("BOA TARDE")) { base = "BOA TARDE"; comp = text.substring(9); }
      else if (text.startsWith("BOA NOITE")) { base = "BOA NOITE"; comp = text.substring(9); }
      else { base = text; }
      
      comp.trim();
      playlist[playlistCount++] = base;
      if (comp.length() > 0) {
        playlist[playlistCount++] = "";
        playlist[playlistCount++] = comp;
      }
      currentMode = "greeting"; 
      currentPlayIndex = 0;
      slideTimer = millis() - 3000;
      isPcDriven = pc;
    }

    void playNextInQueue() {
      if (currentQueueIndex >= queueCount) {
        isProcessingCycle = false;
        startClock();
        lastAutonomousSlide = millis(); 
        return;
      }
      String mod = moduleQueue[currentQueueIndex++];
      bool isPc = !isCycleAutonomous;
  
      if (mod == "greeting") startGreeting(cycleData.greeting, isPc);
      else if (mod == "weather") startWeather(cycleData.wCity, cycleData.wTemp, cycleData.wDesc, cycleData.wIcon, cycleData.wMinMax, isPc);
      else if (mod == "news") startPhrase(cycleData.news, isPc);
      else if (mod == "phrase") startPhrase(cycleData.phrase, isPc);
      else if (mod == "phrase1") startPhrase(String(savedConfig.phrase1), isPc);
      else if (mod == "phrase2") startPhrase(String(savedConfig.phrase2), isPc);
      else if (mod == "phrase3") startPhrase(String(savedConfig.phrase3), isPc);
      else if (mod == "phrase4") startPhrase(String(savedConfig.phrase4), isPc);
      else if (mod == "phrase5") startPhrase(String(savedConfig.phrase5), isPc);
      else if (mod == "alert") {
         // MÁGICA: Se a mensagem foi lida no celular *durante* o ciclo, ele pula e ignora ela!
         if (unreadAlert != "") {
             startPhrase(cycleData.alert, isPc);
         } else {
             playNextInQueue();
             return; 
         }
      }
  
      slideTimer = millis() - 3000;
    }
    
    void drawPixel(int x, int y, bool state) { 
      int maxWidth = globalMaxDevices * 8;
      if (x < clipLeft || x >= maxWidth || y < 0 || y > 7) return;
      mx->setPoint(y, (maxWidth - 1) - x, state); 
    }
    
    void drawChar(int x, int y, char c) {
      if (c >= 'a' && c <= 'z') c -= 32;
      int idx = c - 32;                  
      if (c == '[') idx = 59;
      else if (c == ']') idx = 60;
      else if (idx < 0 || idx > 58) idx = 0;
      for (int row = 0; row < 5; row++) {
        for (int col = 0; col < 3; col++) {
          if (font3x5[idx][row] & (1 << (2 - col))) drawPixel(x + col, y + row, true);
        }
      }
    }
    
    void drawString(int x, int y, String s) {
      int currX = x;
      for (unsigned int i = 0; i < s.length(); i++) { 
        char c = s[i];
        if (c == '[') {
          if (i > 0) currX += 2;
          for (int row = 0; row < 5; row++) {
            for (int col = 0; col < 5; col++) {
              if (arrowUp5x5[row] & (1 << (4 - col))) drawPixel(currX + col, y + row, true);
            }
          }
          currX += 6;
        } 
        else if (c == ']') {
          for (int row = 0; row < 5; row++) {
            for (int col = 0; col < 5; col++) {
              if (arrowDown5x5[row] & (1 << (4 - col))) drawPixel(currX + col, y + row, true);
            }
          }
          currX += 6;
        } 
        // ==========================================
        // NOVO: SE ENCONTRAR O '@', DESENHA O WHATSAPP
        // ==========================================
        else if (c == '@') {
          if (i > 0) currX += 2;
          for (int row = 0; row < 5; row++) {
            for (int col = 0; col < 5; col++) {
              if (iconWpp5x5[row] & (1 << (4 - col))) drawPixel(currX + col, y + row, true);
            }
          }
          currX += 6;
        }
        else {
          drawChar(currX, y, c);
          currX += 4; 
        }
      }
    }

    void startWeather(String city, String temp, String desc, String icon, String minMax, bool pc = true) {
      playlistCount = 0;
      if (city != "") playlist[playlistCount++] = city;
      if (temp != "") playlist[playlistCount++] = temp;
      if (minMax != "") playlist[playlistCount++] = minMax;
      if (desc != "") playlist[playlistCount++] = desc;
      weatherIconCode = icon;
      currentMode = "weather";
      currentPlayIndex = 0;
      slideTimer = millis() - 3000;
      isPcDriven = pc;
    }

    void startPhrase(String text, bool pc = true) {
      playlistCount = 0;
      if (text != "") playlist[playlistCount++] = text;
      currentMode = "phrase"; currentPlayIndex = 0; slideTimer = millis() - 3000;
      isPcDriven = pc; 
    }

    void startClock() {
      currentMode = "clock";
      for(int i=0; i<6; i++) oldDigits[i] = -1; 
    }

    void processPlaylist() {
      int currentDuration = 2800;
      int strWidth = 0;
      int maxWidth = globalMaxDevices * 8;
      int maxW = (currentMode == "phrase" || currentMode == "ap_mode" || currentMode == "boot" || currentMode == "greeting") ?
      maxWidth : (maxWidth - 11);
      
      if (currentPlayIndex > 0 && currentPlayIndex <= playlistCount) {
        String s = playlist[currentPlayIndex - 1];
        strWidth = 0;
        for (unsigned int i = 0; i < s.length(); i++) {
          if (s[i] == '[') {
            if (i > 0) strWidth += 2;
            strWidth += 6;
          }
          else if (s[i] == ']') strWidth += 6;
          else strWidth += 4;
        }
        if (strWidth > 0) strWidth -= 1;
        if (s == "") {
          currentDuration = 10;
        } else if (strWidth > maxW) {
          currentDuration = (maxWidth + strWidth) * savedConfig.scrollSpeed;
        } else if (currentMode == "greeting" && (s == "BOM DIA" || s == "BOA TARDE" || s == "BOA NOITE")) {
          currentDuration = 2000;
        }
      }

      if (millis() - slideTimer > currentDuration) { 
        if (currentPlayIndex == 0) slideTransition("", playlist[0]);
        else if (currentPlayIndex < playlistCount) slideTransition(playlist[currentPlayIndex - 1], playlist[currentPlayIndex]);
        else {
          slideTransition(playlist[currentPlayIndex - 1], "");
          if (currentMode == "ap_mode") {
            currentPlayIndex = 0;
            slideTimer = millis() - 3000;
            return;
          }

          if (isProcessingCycle) {
            playNextInQueue();
          } else if (isPcDriven) {
            currentMode = "idle";
          } else {
            startClock();
            lastAutonomousSlide = millis(); 
            lastPcCommand = 0; 
          }
          return;
        }
        currentPlayIndex++;
        slideTimer = millis();
      } else {
        mx->control(MD_MAX72XX::UPDATE, MD_MAX72XX::OFF);
        mx->clear();
        
        clipLeft = 0;
        if (currentMode == "weather") drawWeatherIcon();
        clipLeft = (currentMode == "phrase" || currentMode == "ap_mode" || currentMode == "greeting") ? 0 : 11;
        if (currentPlayIndex > 0 && currentPlayIndex <= playlistCount) {
          String s = playlist[currentPlayIndex - 1];
          if (s != "") { 
            if (strWidth <= maxW) {
              drawString(getCenteredX(s), 1, s);
            } else {
              long elapsed = millis() - slideTimer;
              int scrollX = maxWidth - (elapsed * (maxWidth + strWidth) / currentDuration);
              drawString(scrollX, 1, s);
            }
          }
        }
        clipLeft = 0;
        mx->control(MD_MAX72XX::UPDATE, MD_MAX72XX::ON);
      }
    }

    void updateClock() {
      timeClient.update();
      int h = timeClient.getHours(); int m = timeClient.getMinutes(); int s = timeClient.getSeconds();
      int newDigits[6] = {h / 10, h % 10, m / 10, m % 10, s / 10, s % 10};
      int maxWidth = globalMaxDevices * 8;
      int freeSpace = maxWidth - 11;
      int startX = savedConfig.showSeconds ?
      11 + (freeSpace - 27) / 2 : 
      11 + (freeSpace - 17) / 2;
      int dX[6] = {startX, startX + 4, startX + 10, startX + 14, startX + 20, startX + 24};
      int colon1 = startX + 8;
      int colon2 = startX + 18;
      bool changed[6] = {false, false, false, false, false, false};
      bool anyChange = false;
      int limit = savedConfig.showSeconds ? 6 : 4;

      if (oldDigits[0] == -1) {
        for(int i = 0; i < 6; i++) oldDigits[i] = newDigits[i];
      }

      for(int i = 0; i < limit; i++) {
        if(oldDigits[i] != newDigits[i]) { 
          changed[i] = true;
          anyChange = true; 
        }
      }

      if (!anyChange && millis() - lastAnimTime <= 150) return;
      if (anyChange && savedConfig.clockSlide) {
        for (int offset = 0; offset <= 7; offset++) {
          mx->control(MD_MAX72XX::UPDATE, MD_MAX72XX::OFF);
          mx->clear(); 
          drawSelectedClockIcon();
          
          drawPixel(colon1, 2, true); drawPixel(colon1, 4, true);
          if (savedConfig.showSeconds) { 
            drawPixel(colon2, 2, true);
            drawPixel(colon2, 4, true); 
          }
          
          for (int i = 0; i < limit; i++) {
            if (changed[i]) {
              drawChar(dX[i], 1 + offset, '0' + oldDigits[i]);
              drawChar(dX[i], -6 + offset, '0' + newDigits[i]);
            } else { 
              drawChar(dX[i], 1, '0' + newDigits[i]);
            }
          }
          mx->control(MD_MAX72XX::UPDATE, MD_MAX72XX::ON);
          delay(20); 
          yield();
        }
      } else {        
        mx->control(MD_MAX72XX::UPDATE, MD_MAX72XX::OFF);
        mx->clear();
        drawSelectedClockIcon();
        drawPixel(colon1, 2, true); drawPixel(colon1, 4, true);
        if (savedConfig.showSeconds) { 
          drawPixel(colon2, 2, true);
          drawPixel(colon2, 4, true); 
        }
        for(int i = 0; i < limit; i++) drawChar(dX[i], 1, '0' + newDigits[i]);
        mx->control(MD_MAX72XX::UPDATE, MD_MAX72XX::ON);
      }
      for(int i = 0; i < 6; i++) oldDigits[i] = newDigits[i];
    }

    void run() {
      if (currentMode == "clock") updateClock();
      else if (currentMode == "idle") { }
      else processPlaylist();
    }
    
    String getCurrentMode() { return currentMode; }
};

SmartMatrix myBoard;

// ==========================================
// VARIÁVEIS DO MOTOR AUTÔNOMO
// ==========================================
unsigned long lastAutonomousWeatherFetch = 0;
unsigned long lastAutonomousNewsFetch = 0;
String autoNewsList[3] = {"", "", ""};
int autoNewsCount = 0;
int currentAutoNewsIdx = 0;

String autoTemp = "";
String autoDesc = "";
String autoIcon = "01d";
String autoMinMax = "";

bool fetchNewsAutonomous() {
  if (!savedConfig.newsEnabled) return false;
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("[NEWS] Erro: WiFi desconectado.");
    return false;
  }
  
  Serial.println("[NEWS] Conectando direto ao RSS do G1 (Sem intermediarios)...");
  
  WiFiClientSecure client;
  client.setInsecure(); 
  client.setBufferSizes(2048, 512); 
  
  HTTPClient http;
  http.setFollowRedirects(HTTPC_STRICT_FOLLOW_REDIRECTS);
  http.setTimeout(10000);

  http.setUserAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36");

  if (http.begin(client, "https://g1.globo.com/rss/g1/")) {
    int httpCode = http.GET();
    Serial.print("[NEWS] Resposta HTTP do G1: ");
    Serial.println(httpCode);

    if (httpCode == 200 || httpCode == 201) {
      autoNewsCount = 0;
      WiFiClient *stream = http.getStreamPtr();
      
      while(stream->find("<item>") && autoNewsCount < 3) {
         if (stream->find("<title>")) {
            String title = stream->readStringUntil('<');
            title.replace("<![CDATA[", "");
            title.replace("]]>", "");
            title.trim();
            if (title.length() > 0) {
              autoNewsList[autoNewsCount] = "NOTICIA: " + removeAccents(title);
              autoNewsList[autoNewsCount].toUpperCase();
              Serial.print("[NEWS] Manchete capturada: ");
              Serial.println(title);
              autoNewsCount++;
            }
         }
      }
      currentAutoNewsIdx = 0;
      Serial.print("[NEWS] Leitura finalizada. Total: ");
      Serial.println(autoNewsCount);
      http.end();
      return autoNewsCount > 0;
    } else {
      Serial.println("[NEWS] Erro: O G1 nao retornou 200 OK.");
    }
    http.end();
  } else {
    Serial.println("[NEWS] Erro: Nao foi possivel conectar ao servidor do G1.");
  }
  return false;
}

bool fetchWeatherAutonomous() {
  if (!savedConfig.weatherEnabled || strlen(savedConfig.apiKey) == 0) return false;
  if (WiFi.status() != WL_CONNECTED) return false;
  
  WiFiClient client;
  HTTPClient http;
  
  String url = "http://api.openweathermap.org/data/2.5/forecast?lat=" + String(savedConfig.lat) + "&lon=" + String(savedConfig.lon) + "&cnt=8&units=metric&lang=pt_br&appid=" + String(savedConfig.apiKey);
  if (http.begin(client, url)) {
    int httpCode = http.GET();
    if (httpCode == 200) {
      String payload = http.getString();
      StaticJsonDocument<256> filter;
      filter["list"][0]["main"]["temp"] = true;
      filter["list"][0]["main"]["temp_min"] = true;
      filter["list"][0]["main"]["temp_max"] = true;
      filter["list"][0]["weather"][0]["description"] = true;
      filter["list"][0]["weather"][0]["icon"] = true;
      DynamicJsonDocument doc(3072);
      DeserializationError err = deserializeJson(doc, payload, DeserializationOption::Filter(filter));
      
      if (!err) {
        float t = doc["list"][0]["main"]["temp"];
        autoTemp = String((int)round(t)) + "C";
        autoDesc = removeAccents(String((const char*)doc["list"][0]["weather"][0]["description"]));
        autoDesc.toUpperCase();
        autoIcon = String((const char*)doc["list"][0]["weather"][0]["icon"]);
        float minT = 999.0;
        float maxT = -999.0;
        JsonArray list = doc["list"].as<JsonArray>();
        for (JsonObject item : list) {
          float temp_min = item["main"]["temp_min"];
          float temp_max = item["main"]["temp_max"];
          if (temp_min < minT) minT = temp_min;
          if (temp_max > maxT) maxT = temp_max;
        }

        autoMinMax = "]" + String((int)round(minT)) + "C[" + String((int)round(maxT)) + "C";
        http.end();
        return true; 
      }
    }
    http.end();
  }
  return false;
}

// ==========================================
// ROTA DA API (RECEPÇÃO DO APP MOBILE)
// ==========================================
void handleApiMessage() {
  if (server.method() == HTTP_OPTIONS) {
    server.sendHeader("Access-Control-Allow-Origin", "*");
    server.sendHeader("Access-Control-Allow-Headers", "Content-Type");
    server.send(204);
    return;
  }

  if (!server.hasArg("plain")) return;
  String body = server.arg("plain");
  DynamicJsonDocument doc(2048); 
  deserializeJson(doc, body);

  String mode = doc["mode"];
  
  // SOLUÇÃO: Não reinicia a pausa do ciclo automático se for comando de background!
  if (mode != "config" && mode != "ping" && mode != "clear_notif") {
    lastPcCommand = millis();
  }
  
  if (mode == "cycle") {
    myBoard.startMegaCycle(doc);
  }
  else if (mode == "weather") {
    myBoard.cancelCycle();
    myBoard.startWeather(doc["city"], doc["temp"], doc["desc"], doc["icon"], doc["minMax"], false);
  }
  else if (mode == "phrase") { 
    myBoard.cancelCycle();
    const char* txt = doc["text"];
    myBoard.startPhrase(txt ? String(txt) : "", false);
  }
  else if (mode == "notification") { 
    myBoard.cancelCycle();
    const char* txt = doc["text"];
    unreadAlert = txt ? String(txt) : "";
    myBoard.startPhrase(unreadAlert, false); 
  }
  else if (mode == "clear_notif") { 
    unreadAlert = ""; 
    server.send(200, "application/json", "{\"status\":\"sucesso\"}");
    return;
  }
  else if (mode == "clock") {
    myBoard.cancelCycle();
    myBoard.startClock();
  }
  else if (mode == "config") {
    const char* icon = doc["clockIcon"];
    if (doc.containsKey("greetings")) {
      savedConfig.greetM_en = doc["greetings"]["bomDia"]["enabled"];
      if (doc["greetings"]["bomDia"]["text"]) strlcpy(savedConfig.greetM_txt, doc["greetings"]["bomDia"]["text"], sizeof(savedConfig.greetM_txt));
      
      savedConfig.greetA_en = doc["greetings"]["boaTarde"]["enabled"];
      if (doc["greetings"]["boaTarde"]["text"]) strlcpy(savedConfig.greetA_txt, doc["greetings"]["boaTarde"]["text"], sizeof(savedConfig.greetA_txt));
      
      savedConfig.greetN_en = doc["greetings"]["boaNoite"]["enabled"];
      if (doc["greetings"]["boaNoite"]["text"]) strlcpy(savedConfig.greetN_txt, doc["greetings"]["boaNoite"]["text"], sizeof(savedConfig.greetN_txt));

      savedConfig.newsEnabled = doc["newsEnabled"];
      if (doc.containsKey("newsInterval")) {
        savedConfig.newsInterval = doc["newsInterval"].as<uint16_t>();
      }
    }
    if (icon) strlcpy(savedConfig.clockIcon, icon, sizeof(savedConfig.clockIcon));
    if (doc.containsKey("cycleDuration")) {
      savedConfig.cycleDuration = doc["cycleDuration"].as<uint16_t>();
    } else if (savedConfig.cycleDuration == 0) {
      savedConfig.cycleDuration = 60;
    }
    
    const char* apiKey = doc["apiKey"];
    if (apiKey) strlcpy(savedConfig.apiKey, apiKey, sizeof(savedConfig.apiKey));
    
    const char* lat = doc["lat"];
    if (lat) strlcpy(savedConfig.lat, lat, sizeof(savedConfig.lat));
    
    const char* lon = doc["lon"];
    if (lon) strlcpy(savedConfig.lon, lon, sizeof(savedConfig.lon));
    
    const char* city = doc["cityName"];
    if (city) strlcpy(savedConfig.cityName, city, sizeof(savedConfig.cityName));
    savedConfig.weatherEnabled = doc["weatherEnabled"];
    savedConfig.showCity = doc["showCity"];
    savedConfig.showTemp = doc["showTemp"];
    savedConfig.showDesc = doc["showDesc"];
    savedConfig.showMinMax = doc["showMinMax"];
    savedConfig.clockSlide = doc["clockSlide"];
    savedConfig.showSeconds = doc["showSeconds"];
    savedConfig.scrollSpeed = doc["scrollSpeed"] | 25;
    savedConfig.phrasesEnabled = doc["phrasesEnabled"];
    if (doc.containsKey("randomPhrases")) savedConfig.randomPhrases = doc["randomPhrases"];
    if (doc.containsKey("maxDevices")) {
      int newDevices = doc["maxDevices"].as<int>();
      if (newDevices == 4 || newDevices == 8) {
        if (savedConfig.maxDevices != newDevices) {
          savedConfig.maxDevices = newDevices;
          saveConfig();
          delay(500);
          ESP.restart();
          return;
        }
      }
    }
    if (doc.containsKey("phrase1")) strlcpy(savedConfig.phrase1, doc["phrase1"], sizeof(savedConfig.phrase1));
    if (doc.containsKey("phrase2")) strlcpy(savedConfig.phrase2, doc["phrase2"], sizeof(savedConfig.phrase2));
    if (doc.containsKey("phrase3")) strlcpy(savedConfig.phrase3, doc["phrase3"], sizeof(savedConfig.phrase3));
    if (doc.containsKey("phrase4")) strlcpy(savedConfig.phrase4, doc["phrase4"], sizeof(savedConfig.phrase4));
    if (doc.containsKey("phrase5")) strlcpy(savedConfig.phrase5, doc["phrase5"], sizeof(savedConfig.phrase5));
    if (doc.containsKey("utcOffset")) {
      savedConfig.utcOffset = doc["utcOffset"].as<long>();
      timeClient.setTimeOffset(savedConfig.utcOffset); 
    }
    
    if (doc.containsKey("news1")) {
      autoNewsCount = 0;
      if (doc["news1"].as<String>() != "") { autoNewsList[autoNewsCount++] = doc["news1"].as<String>(); }
      if (doc.containsKey("news2") && doc["news2"].as<String>() != "") { autoNewsList[autoNewsCount++] = doc["news2"].as<String>(); }
      if (doc.containsKey("news3") && doc["news3"].as<String>() != "") { autoNewsList[autoNewsCount++] = doc["news3"].as<String>(); }
      
      if (autoNewsCount > 0) {
        lastAutonomousNewsFetch = millis(); 
      }
    }
    saveConfig();
  }
  else if (mode == "change_icon") {
    const char* icon = doc["icon"];
    if (icon) strlcpy(savedConfig.clockIcon, icon, sizeof(savedConfig.clockIcon));
    server.send(200, "application/json", "{\"status\":\"sucesso\"}");
    return;
  }
  else if (mode == "reset_wifi") {
    server.send(200, "application/json", "{\"status\":\"reiniciando\"}");
    delay(500);
    WiFiManager wm;
    wm.resetSettings(); 
    ESP.restart();
    return;
  }
  
  server.send(200, "application/json", "{\"status\":\"sucesso\"}");
}

// ==========================================
// SETUP & LOOP
// ==========================================
void setup() {
  Serial.begin(115200);
  while (!Serial && millis() < 3000); 
  delay(1000); 
  Serial.println("\n\n--- INICIANDO MATRIX HUB ---");
  Serial.flush(); 

  loadConfig(); 
  timeClient.setTimeOffset(savedConfig.utcOffset);
  globalMaxDevices = savedConfig.maxDevices;
  
  mx = new MD_MAX72XX(HARDWARE_TYPE, CS_PIN, globalMaxDevices);
  mx->begin();
  mx->control(MD_MAX72XX::INTENSITY, 3);
  mx->clear();
  myBoard.bootTransition("", "MATRIX");
  delay(1000);
  myBoard.bootTransition("MATRIX", "DE LED");
  delay(1000);
  myBoard.bootTransition("DE LED", "CONECTANDO");
  WiFi.mode(WIFI_STA);
  WiFi.begin(); 

  unsigned long startAttempt = millis();
  unsigned long lastDotAnim = 0;
  int dotProgress = 0;

  while (WiFi.status() != WL_CONNECTED && millis() - startAttempt < 15000) {
    if (millis() - lastDotAnim > 100) {
      lastDotAnim = millis();
      myBoard.drawConnecting(dotProgress);
      dotProgress++;
      
      if (dotProgress >= 64) dotProgress = 0;
    }
    delay(10);
    yield(); 
  }

  if (WiFi.status() != WL_CONNECTED) {
    WiFiManager wm;
    wm.setConfigPortalBlocking(false); 
    wm.startConfigPortal("Painel_Matrix");
    myBoard.startAPMode(); 

    while (WiFi.status() != WL_CONNECTED) {
      wm.process();
      myBoard.run();
      yield();
    }
  }

  mx->control(MD_MAX72XX::UPDATE, MD_MAX72XX::OFF);
  mx->clear();
  mx->control(MD_MAX72XX::UPDATE, MD_MAX72XX::ON);

  String ipStr = WiFi.localIP().toString();
  
  myBoard.bootTransition("CONECTANDO", ipStr);
  delay(2500); 
  
  myBoard.bootTransition(ipStr, "");
  timeClient.begin();
  server.on("/api/message", HTTP_ANY, handleApiMessage);
  server.enableCORS(true);
  server.begin();
  discoveryUDP.begin(8888);
  timeClient.update();

  lastAutonomousSlide = millis();
  myBoard.startClock();
  myBoard.run();
}

unsigned long lastWiFiCheck = 0;
int wifiFailCount = 0;
void loop() {
  unsigned long currentMillis = millis();

  int packetSize = discoveryUDP.parsePacket();
  if (packetSize) {
    char incomingPacket[255];
    int len = discoveryUDP.read(incomingPacket, 255);
    if (len > 0) incomingPacket[len] = 0;
    if (String(incomingPacket).indexOf("MATRIX_PING") >= 0) { 
      discoveryUDP.beginPacket(discoveryUDP.remoteIP(), discoveryUDP.remotePort());
      discoveryUDP.write("MATRIX_PONG");
      discoveryUDP.endPacket();
    }
  }
  
  if (currentMillis - lastWiFiCheck >= 10000) {
    if (WiFi.status() != WL_CONNECTED) {
      wifiFailCount++;
      WiFi.reconnect();
      if (wifiFailCount >= 18) ESP.restart(); 
    } else { wifiFailCount = 0; }
    lastWiFiCheck = currentMillis;
  }

  if (WiFi.status() == WL_CONNECTED) server.handleClient(); 
  
  unsigned long timeoutTolerance = (savedConfig.cycleDuration * 1000UL) + 15000UL;

  if (lastPcCommand == 0 || (currentMillis - lastPcCommand > timeoutTolerance)) {
    
    if (lastAutonomousWeatherFetch == 0 || (currentMillis - lastAutonomousWeatherFetch > 600000)) {
      if (WiFi.status() == WL_CONNECTED) {
        bool success = fetchWeatherAutonomous();
        if (success) {
          lastAutonomousWeatherFetch = currentMillis;
        } else {
          lastAutonomousWeatherFetch = (currentMillis > 585000) ? (currentMillis - 585000) : 1;
        }
      }
    }

    unsigned long newsIntervalMs = savedConfig.newsInterval * 60000UL;
    if (newsIntervalMs < 600000UL) newsIntervalMs = 600000UL; 

    if (lastAutonomousNewsFetch == 0 || (currentMillis - lastAutonomousNewsFetch > newsIntervalMs)) {
      if (WiFi.status() == WL_CONNECTED) {
        if (fetchNewsAutonomous()) lastAutonomousNewsFetch = currentMillis;
        else lastAutonomousNewsFetch = (currentMillis > (newsIntervalMs - 60000)) ? (currentMillis - (newsIntervalMs - 60000)) : 1;
      }
    }

    unsigned long visualInterval = 15000UL;
    if (savedConfig.cycleDuration > 180) {
      visualInterval = (savedConfig.cycleDuration - 180) * 1000UL;
    }

    // SOLUÇÃO DA PAUSA: Respeita o timer e garante que só inicie se estiver no relógio
    if ((lastAutonomousSlide == 0 || (currentMillis - lastAutonomousSlide > visualInterval)) && myBoard.getCurrentMode() == "clock") {
       
       if (savedConfig.weatherEnabled || savedConfig.newsEnabled || savedConfig.greetM_en || savedConfig.greetA_en || savedConfig.greetN_en || savedConfig.phrasesEnabled) {
         
         String newsToSend = "";
         if (savedConfig.newsEnabled && autoNewsCount > 0) {
           newsToSend = autoNewsList[currentAutoNewsIdx];
           currentAutoNewsIdx = (currentAutoNewsIdx + 1) % autoNewsCount; 
         }

         myBoard.startAutonomousCycle(timeClient.getHours(), autoTemp, autoDesc, autoIcon, autoMinMax, newsToSend);
       }
    }
  }
  
  myBoard.run();         
}
