import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { palette } from './theme';

const sections = [
  {
    title: 'Hesap ve profil',
    text: 'E-posta adresin hesap açma, giriş ve şifre sıfırlama için kullanılır. Kullanıcı adın, yorumların ve paylaşmayı seçtiğin fotoğraflar görünebilir. Giriş yapan üyeler gezgin profilini açabilir. Bir fotoğrafı beğenirsen paylaşan kişi kullanıcı adını Bildirimler’de görür. Misafirler, açık mekân sayfalarındaki fotoğrafları ve yorumları görebilir. E-posta adresin, şifren ve isteğe bağlı doğum gününün gün ve ayı diğer kullanıcılara gösterilmez.',
  },
  {
    title: 'Konum ve check-in',
    text: 'Konum izni verirsen Venue, haritada yerini göstermek ve mekâna yakınlığını hesaplamak için GPS konumunu kullanır. Check-in, sohbet erişimi ve konuma bağlı fotoğraf paylaşımı için ölçüm sunucuda kontrol edilir. Check-in kaydında GPS koordinatların yerine hesap, mekân ve son check-in zamanı tutulur. Diğer üyeler, işletmeler ve misafirler mekândaki toplam sayıyı görür. İşletmenin haritada yayımladığı mekân konumu herkese açıktır. Yakındaki duyuruları açarsan uygulama açıkken telefonun, konumunu mekânların harita noktalarıyla cihazda karşılaştırır. Arka planda bildir seçeneğini de açarsan iPhone, seçili mekânların yakın çevresine girdiğinde Venue’ye konum bölgesi olayı iletebilir. Bu özellikler için telefon konumun sunucuya gönderilmez. Konum iznini cihaz ayarlarından değiştirebilirsin.',
  },
  {
    title: 'Sohbet, şikâyet ve engelleme',
    text: 'Mekân sohbetinde aktif check-in yapan üyeler son üç saatin mesajlarını görebilir. Anonim gönderimde diğer katılımcılar takma adını görür. Gönderen hesabı sunucuda kayda bağlı kalır. Şikâyet gönderildiğinde yetkili yönetici şikâyet nedenini ve ilgili içeriği inceleyebilir. Engellediğin hesabın normal mesajları, yorumları ve fotoğraf paylaşımları uygulama içinde sana gösterilmez. Engellerini profilinden yönetebilirsin. Etkinliğe başvurursan kullanıcı adın ve başvuru kaydın etkinliği düzenleyen mekân sahibine görünür. Başvurunu etkinlik ekranından geri çekebilirsin.',
  },
  {
    title: 'İşletme başvuruları',
    text: 'Başvuru formundaki iletişim bilgileri, işletme sahibinin adı, adresi ve vergi bilgileri başvuruyu inceleyen yetkili yöneticilere açıktır. Takip kodunu bilen kişi yalnızca başvuru durumunu ve varsa değerlendirme notunu görebilir. Takip kodunu özel tut. Başvurunun onaylanması form bilgilerini mekân sayfasında yayımlamaz. İşletme, herkese gösterilecek mekân bilgilerini panelinden ayrıca girer.',
  },
  {
    title: 'Kullanılan hizmetler',
    text: 'Hesaplar, uygulama verileri ve yüklenen dosyalar Supabase altyapısında işlenir. Hesap e-postaları e-posta hizmeti üzerinden gönderilir. İzin verdiğinde cihaz bildirim belirteci, bildirim iletimi için Expo ve cihazının bildirim hizmetiyle kullanılır. Mekân Öneri özelliğini kullanırsan yazdığın istek Google Gemini’ye gönderilir. Eşleştirme Venue’nün kendi kataloğuyla yapılır. İşletme hesabından yapay zekâyla menü okuttuğunda, seçtiğin menü dosyası da Gemini’ye gönderilir.',
  },
  {
    title: 'Paylaşımlar ve hesabın',
    text: 'Kendi yorum ve gezgin fotoğraflarını ilgili ekrandan silebilirsin. Hesabını silme işlemini profil veya işletme panelinden başlatabilirsin. Uygulamanın konum, kamera, fotoğraf ve bildirim izinlerini cihaz ayarlarından yönetebilirsin.',
  },
];

export default function PrivacyScreen() {
  return <ScrollView style={styles.page} contentContainerStyle={styles.content}>
    <Text accessibilityRole="header" style={styles.title}>Venue’de verilerin nasıl kullanılır?</Text>
    {sections.map(section => <View key={section.title} style={styles.section}>
      <Text accessibilityRole="header" style={styles.heading}>{section.title}</Text>
      <Text style={styles.body}>{section.text}</Text>
    </View>)}
  </ScrollView>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: palette.surface },
  content: { padding: 20, paddingBottom: 36, gap: 18 },
  title: { color: palette.ink, fontWeight: '800', fontSize: 24 },
  section: { gap: 6 },
  heading: { color: palette.accentPressed, fontWeight: '700', fontSize: 17 },
  body: { color: palette.ink, fontSize: 15, lineHeight: 23 },
});
