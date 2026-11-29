import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

/** Полный текст согласия на обработку персональных данных (152-ФЗ). */
export function PrivacyPolicyText({ masterName }: { masterName: string }) {
  return (
    <div className="space-y-3 text-sm leading-relaxed text-foreground">
      <p>
        Отправляя форму записи на этом сайте, я как субъект персональных данных в соответствии с
        Федеральным законом от 27.07.2006 № 152-ФЗ «О персональных данных» свободно, своей волей и в
        своём интересе даю <span className="font-medium">{masterName}</span> (далее — Оператор)
        согласие на обработку моих персональных данных на следующих условиях:
      </p>
      <ol className="list-decimal space-y-2 pl-5">
        <li>
          Состав обрабатываемых данных: имя, номер телефона, текст комментария к записи (если
          указан).
        </li>
        <li>
          Цели обработки: запись на услуги мастера, подтверждение, перенос и отмена записи, связь со
          мной по вопросам записи.
        </li>
        <li>
          Действия с данными: сбор, запись, систематизация, накопление, хранение, уточнение
          (обновление, изменение), использование, обезличивание, блокирование, удаление, уничтожение.
          Обработка ведётся с использованием средств автоматизации (сервис онлайн-записи), без
          передачи данных третьим лицам, за исключением хостинг-провайдера сервиса, обеспечивающего
          его техническую работу.
        </li>
        <li>
          Срок обработки: до достижения целей обработки либо до момента отзыва мною настоящего
          согласия.
        </li>
        <li>
          Я вправе отозвать согласие и потребовать удаления своих персональных данных, обратившись к
          Оператору по телефону или лично, а также реализовать иные права, предусмотренные статьёй
          14 Закона № 152-ФЗ.
        </li>
        <li>Согласие вступает в силу с момента отправки формы записи.</li>
      </ol>
    </div>
  );
}

/** Ссылка/кнопка, открывающая диалог с полным текстом согласия. */
export function PrivacyPolicyDialog({
  masterName,
  triggerClassName,
  children,
}: {
  masterName: string;
  triggerClassName?: string;
  children?: React.ReactNode;
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" className={triggerClassName ?? "cursor-pointer underline underline-offset-2 hover:text-foreground"}>
          {children ?? "Полный текст согласия"}
        </button>
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Согласие на обработку персональных данных</DialogTitle>
          <DialogDescription>
            В соответствии с Федеральным законом от 27.07.2006 № 152-ФЗ «О персональных данных»
          </DialogDescription>
        </DialogHeader>
        <PrivacyPolicyText masterName={masterName} />
      </DialogContent>
    </Dialog>
  );
}
